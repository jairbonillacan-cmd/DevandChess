import { type EcoOpening, formatSan, type OpeningExplorerResult } from '@escaque/shared';
import { Chess } from 'chess.js';
import { Compass, Copy, RotateCcw, Search } from 'lucide-solid';
import { createEffect, createMemo, createSignal, For, onCleanup, onMount, Show } from 'solid-js';
import { ChessboardSolid } from '../../components/board/ChessboardSolid';
import { WdlBar } from '../../components/board/WdlBar';
import {
  DuBadge,
  DuIconSwapButton,
  DuPrettyChoice,
  DuPrettyDetails,
  DuSkeletonReveal,
  DuTag,
} from '../../components/devand/DevandPrimitives';
import { apiRequest, fetchExplorerCached, getCachedExplorer, isAbortError } from '../../lib/api';
import { lang, localeTag, tr } from '../../lib/i18n';
import { playChessSound } from '../../lib/sound';
import { boardPrefs, openInAnalysis, profile, showToast } from '../../store/appStore';

interface ExplorerCompat extends OpeningExplorerResult {
  offline?: boolean;
  opening?: { eco: string; name: string };
}

const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

export function EcoExplorerView() {
  const notation = () => profile()?.notation ?? 'en';
  const soundOn = () => boardPrefs().soundEnabled;

  let disposed = false;

  const [expFen, setExpFen] = createSignal(START_FEN);
  const [expSource, setExpSource] = createSignal<'lichess' | 'masters'>('lichess');
  const [expData, setExpData] = createSignal<ExplorerCompat | null>(null);
  const [loadingExp, setLoadingExp] = createSignal(false);
  const [ecoSearch, setEcoSearch] = createSignal('');
  const [ecoResults, setEcoResults] = createSignal<EcoOpening[]>([]);
  const [loadingEco, setLoadingEco] = createSignal(true);

  const sourceOptions = createMemo(() => [
    { id: 'lichess' as const, label: 'Lichess' },
    { id: 'masters' as const, label: tr('Masters', 'Maestros') },
  ]);

  onMount(() => {
    onCleanup(() => {
      disposed = true;
    });
  });

  createEffect(() => {
    const fen = expFen();
    const src = expSource();
    const cached = getCachedExplorer(fen, src);
    if (cached) {
      setExpData(cached as ExplorerCompat);
      setLoadingExp(false);
      return;
    }
    const ac = new AbortController();
    setLoadingExp(true);
    void fetchExplorerCached(fen, src, { signal: ac.signal, laneKey: 'openings-explorer' })
      .then((d) => {
        if (!ac.signal.aborted && !disposed) setExpData(d as ExplorerCompat);
      })
      .catch(() => {})
      .finally(() => {
        if (!ac.signal.aborted && !disposed) setLoadingExp(false);
      });
    onCleanup(() => {
      ac.abort();
    });
  });

  createEffect(() => {
    const q = ecoSearch();
    const ac = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const res = await apiRequest<{ openings: EcoOpening[] }>(
          `/api/openings/eco/search?q=${encodeURIComponent(q)}&limit=20`,
          { signal: ac.signal }
        );
        if (!ac.signal.aborted && !disposed) setEcoResults(res.openings);
      } catch (err) {
        if (!isAbortError(err)) {
          // ignore search error
        }
      } finally {
        if (!ac.signal.aborted && !disposed) setLoadingEco(false);
      }
    }, 160);
    onCleanup(() => {
      ac.abort();
      window.clearTimeout(timer);
    });
  });

  return (
    <div class="grid grid-cols-1 items-start gap-4 xl:grid-cols-12">
      <div class="space-y-2.5 xl:col-span-5">
        <div class="flex justify-center">
          <ChessboardSolid
            fen={expFen()}
            onMove={(from, to, promo) => {
              const c = new Chess(expFen());
              const m = c.move({ from, to, promotion: promo ?? 'q' });
              if (m) {
                setExpFen(c.fen());
                playChessSound('move', soundOn());
              }
            }}
            maxWidth={500}
          />
        </div>
        <div class="mx-auto flex w-full max-w-[500px] flex-wrap items-center justify-between gap-2">
          <div class="flex items-center gap-1.5">
            <button type="button" onClick={() => setExpFen(START_FEN)} class="dc-tool-btn dc-tool-btn--tonal">
              <RotateCcw class="h-3.5 w-3.5" aria-hidden="true" />
              <span>{tr('Starting position', 'Posición inicial')}</span>
            </button>
            <DuIconSwapButton
              icon={() => <Copy class="h-3.5 w-3.5" aria-hidden="true" />}
              iconOnly
              title={tr('Copy FEN', 'Copiar FEN')}
              ariaLabel={tr('Copy explorer FEN', 'Copiar FEN del explorador')}
              class="dc-tool-btn dc-tool-btn--icon dc-tool-btn--tonal"
              onClick={async () => {
                try {
                  await navigator.clipboard?.writeText(expFen());
                  showToast(tr('FEN copied.', 'FEN copiada.'), 'ok');
                } catch {
                  showToast(tr('Could not access clipboard.', 'No se pudo acceder al portapapeles.'), 'info');
                }
              }}
            />
          </div>
          <DuPrettyChoice
            compact
            ariaLabel={tr('Explorer source', 'Fuente del explorador')}
            value={expSource()}
            onChange={setExpSource}
            options={sourceOptions()}
          />
        </div>
      </div>

      <div class="space-y-3 xl:col-span-7">
        <section class="content-box surface-container-low" style={{ padding: '16px', gap: '12px' }}>
          <div class="flex flex-wrap items-center justify-between gap-2">
            <h3 class="text-[13px] font-semibold text-[var(--text-primary)] flex items-center gap-2 m-0">
              <Compass class="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
              <span>{tr('Opening statistics', 'Estadísticas de apertura')}</span>
            </h3>
            <Show when={expData()?.opening}>
              {(op) => (
                <DuBadge tone="primary" size="sm">
                  {op().eco} · {op().name}
                </DuBadge>
              )}
            </Show>
          </div>

          <DuSkeletonReveal loading={loadingExp() && !expData()} variant="lines" rows={5}>
            <Show
              when={(expData()?.moves?.length ?? 0) > 0}
              fallback={
                <p class="text-[12px] text-[var(--text-muted)] m-0">
                  {tr(
                    'No explorer games for this position. Offline ECO search remains available below.',
                    'Sin estadísticas para esta posición; el buscador ECO offline sigue disponible abajo.'
                  )}
                </p>
              }
            >
              <div class="space-y-0.5">
                <For each={(expData()?.moves ?? []).slice(0, 8)}>
                  {(m) => {
                    const tot = Math.max(1, m.white + m.draws + m.black);
                    return (
                      <button
                        type="button"
                        onClick={() => {
                          const c = new Chess(expFen());
                          if (c.move(m.san)) setExpFen(c.fen());
                        }}
                        class="flex w-full items-center gap-2.5 rounded-[8px] bg-transparent hover:bg-[var(--dc-row-hover)] px-2.5 py-1.5 text-left transition-colors cursor-pointer border-0"
                      >
                        <span
                          class="w-12 text-[12.5px] font-semibold text-[var(--text-primary)]"
                          style={{ 'font-family': 'var(--app-mono-font)' }}
                        >
                          {formatSan(m.san, notation())}
                        </span>
                        <span class="w-20 text-right text-[11.5px] text-[var(--text-muted)] tabular-nums">
                          {tot.toLocaleString(localeTag())}
                        </span>
                        <div class="flex-1">
                          <WdlBar white={m.white} draws={m.draws} black={m.black} />
                        </div>
                        <span class="w-12 text-right text-[11.5px] text-[var(--text-muted)] tabular-nums">
                          {m.averageRating ?? '—'}
                        </span>
                      </button>
                    );
                  }}
                </For>
              </div>

              <Show when={(expData()?.topGames?.length ?? 0) > 0}>
                <div class="pt-2">
                  <DuPrettyDetails
                    summary={tr('Notable games', 'Partidas notables')}
                    badge={expData()?.topGames.length}
                  >
                    <div class="divide-y divide-[var(--border-subtle)] pt-1">
                      <For each={(expData()?.topGames ?? []).slice(0, 5)}>
                        {(g) => (
                          <div class="flex items-center justify-between gap-2 px-1 py-1.5">
                            <span class="truncate text-[12px] text-[var(--text-primary)] min-w-0">
                              <strong>{g.white.name}</strong> vs <strong>{g.black.name}</strong>
                              {g.year ? ` (${g.year})` : ''}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                openInAnalysis({
                                  pgn: g.pgn || undefined,
                                  fen: g.pgn ? undefined : expFen(),
                                  title: `${g.white.name} - ${g.black.name}`,
                                  newTab: true,
                                })
                              }
                              class="dc-tool-btn dc-tool-btn--compact dc-tool-btn--tonal shrink-0"
                            >
                              {tr('Analyze', 'Analizar')}
                            </button>
                          </div>
                        )}
                      </For>
                    </div>
                  </DuPrettyDetails>
                </div>
              </Show>
            </Show>
          </DuSkeletonReveal>
        </section>

        <section class="content-box surface-container-low" style={{ padding: '16px', gap: '10px' }}>
          <div class="relative">
            <Search
              class="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--text-muted)]"
              aria-hidden="true"
            />
            <input
              type="search"
              autocomplete="off"
              aria-label={tr('Search offline ECO openings', 'Buscar aperturas ECO offline')}
              value={ecoSearch()}
              onInput={(e) => setEcoSearch(e.currentTarget.value)}
              placeholder={tr(
                'Search 3,865 offline ECO openings (e.g. Sicilian, C50)…',
                'Buscar en 3,865 aperturas ECO offline (ej. Siciliana, C50)…'
              )}
              class="style-2 full-width"
              style={{ 'padding-inline-start': '34px' }}
            />
          </div>
          <DuSkeletonReveal loading={loadingEco()} variant="lines" rows={5}>
            <div class="max-h-56 overflow-y-auto space-y-0.5">
              <For each={ecoResults()}>
                {(op) => (
                  <button
                    type="button"
                    onClick={() => {
                      const c = new Chess();
                      try {
                        c.loadPgn(op.pgn);
                        setExpFen(c.fen());
                      } catch {
                        // ignore
                      }
                    }}
                    class="flex w-full min-w-0 items-center gap-2.5 rounded-[8px] bg-transparent px-2.5 py-1.5 text-left transition-colors hover:bg-[var(--dc-row-hover)] cursor-pointer border-0"
                  >
                    <DuTag tone="primary" size="xs" mono class="shrink-0">
                      {op.eco}
                    </DuTag>
                    <span class="min-w-0 flex-1 truncate text-[12.5px] font-medium text-[var(--text-primary)]">
                      {lang() === 'es' ? op.nameEs || op.name : op.name}
                    </span>
                    <span class="max-w-[160px] shrink-0 truncate text-[11.5px] text-[var(--text-muted)]">
                      {op.pgn}
                    </span>
                  </button>
                )}
              </For>
            </div>
          </DuSkeletonReveal>
        </section>
      </div>
    </div>
  );
}
