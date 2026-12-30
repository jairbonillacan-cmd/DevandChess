import { formatSan, type GameRecord, type OpponentMoveNode, type OpponentPrepReport } from '@escaque/shared';
import {
  BarChart3,
  CloudDownload,
  GitBranch,
  Microscope,
  Plus,
  Search,
  Trash2,
  UserSearch,
} from 'lucide-solid';
import { createEffect, createMemo, createSignal, For, onCleanup, onMount, Show } from 'solid-js';
import { WdlBar } from '../../components/board/WdlBar';
import {
  DuMatrixThinking,
  DuModal,
  DuPrettyChoice,
  DuPrettyDetails,
  DuPrettyTabs,
  DuSwitch,
} from '../../components/devand/DevandPrimitives';
import { api, apiRequest, isAbortError } from '../../lib/api';
import { lang, tr } from '../../lib/i18n';
import { openInAnalysis, profile, showToast } from '../../store/appStore';

interface LocalReportCompat {
  playerLabel?: string;
  totalGames: number;
  averageAccuracy?: number | null;
  avgAccuracy?: number | null;
  asWhite?: { wins: number; draws: number; losses: number };
  asBlack?: { wins: number; draws: number; losses: number };
  byColor?: {
    white: { wins: number; draws: number; losses: number };
    black: { wins: number; draws: number; losses: number };
  };
  openings?: Array<{
    eco: string;
    name: string;
    color: 'white' | 'black';
    games: number;
    wins: number;
    draws: number;
    losses: number;
    scorePct: number;
  }>;
  topOpenings?: Array<{
    eco: string;
    name: string;
    color?: 'white' | 'black';
    games: number;
    wins: number;
    draws: number;
    losses: number;
    scorePct: number;
  }>;
}

const SOURCE_FILTERS = [
  { id: 'all', labelEn: 'All', labelEs: 'Todas' },
  { id: 'sparring', labelEn: 'Local Play', labelEs: 'Locales' },
  { id: 'tournament', labelEn: 'Tournaments', labelEs: 'Torneos' },
  { id: 'lichess', labelEn: 'Lichess', labelEs: 'Lichess' },
  { id: 'chesscom', labelEn: 'Chess.com', labelEs: 'Chess.com' },
  { id: 'pgn', labelEn: 'PGN', labelEs: 'PGN' },
] as const;

function OpponentMoveTreeRow(props: { node: OpponentMoveNode; notation: 'es' | 'en'; depth: number }) {
  const moveLabel = createMemo(() => {
    const moveNum = Math.ceil(props.node.ply / 2);
    const prefix = props.node.ply % 2 === 1 ? `${moveNum}. ` : `${moveNum}… `;
    return `${prefix}${formatSan(props.node.san, props.notation)}`;
  });

  return (
    <div
      style={{
        'padding-inline-start': `${props.depth * 14}px`,
        'content-visibility': 'auto',
        'contain-intrinsic-size': 'auto 38px',
      }}
    >
      <Show
        when={props.node.children.length > 0}
        fallback={
          <div class="grid grid-cols-12 items-center gap-2 rounded-[8px] bg-[var(--bg-elevated)] px-3 py-1.5 text-[12px]">
            <span class="col-span-3 font-medium text-[var(--text-primary)] truncate">
              {moveLabel()}
              <Show when={props.node.eco}>
                <span class="ml-1.5 text-[var(--text-muted)]">{props.node.eco}</span>
              </Show>
            </span>
            <span class="col-span-2 text-right text-[11.5px] text-[var(--text-muted)] tabular-nums">
              {props.node.games}g · {props.node.scorePct}%
            </span>
            <div class="col-span-5">
              <WdlBar
                white={props.node.wins}
                draws={props.node.draws}
                black={props.node.losses}
                whitePct={props.node.winPct}
                drawPct={props.node.drawPct}
                blackPct={props.node.lossPct}
              />
            </div>
            <span class="col-span-2 text-right text-[11.5px] text-[var(--text-muted)] tabular-nums">
              {props.node.averageElo ?? '—'}
            </span>
          </div>
        }
      >
        <DuPrettyDetails
          open={props.depth === 0}
          summary={
            <div class="grid w-full grid-cols-12 items-center gap-2 pr-2">
              <span class="col-span-3 text-[12px] font-medium text-[var(--text-primary)] truncate">
                {moveLabel()}
                <Show when={props.node.eco}>
                  <span class="ml-1.5 text-[var(--text-muted)]">{props.node.eco}</span>
                </Show>
              </span>
              <span class="col-span-2 text-right text-[11.5px] text-[var(--text-muted)] tabular-nums">
                {props.node.games}g · {props.node.scorePct}%
              </span>
              <div class="col-span-5">
                <WdlBar
                  white={props.node.wins}
                  draws={props.node.draws}
                  black={props.node.losses}
                  whitePct={props.node.winPct}
                  drawPct={props.node.drawPct}
                  blackPct={props.node.lossPct}
                />
              </div>
              <span class="col-span-2 text-right text-[11.5px] text-[var(--text-muted)] tabular-nums">
                {props.node.averageElo ?? '—'}
              </span>
            </div>
          }
        >
          <div class="space-y-1 pt-1">
            <For each={props.node.children.slice(0, 6)}>
              {(child) => (
                <OpponentMoveTreeRow node={child} notation={props.notation} depth={props.depth + 1} />
              )}
            </For>
          </div>
        </DuPrettyDetails>
      </Show>
    </div>
  );
}

export function DatabaseModule() {
  const notation = () => profile()?.notation ?? 'en';

  let disposed = false;
  let gamesAbort: AbortController | null = null;
  let reportAbort: AbortController | null = null;
  let prepAbort: AbortController | null = null;

  const [tab, setTab] = createSignal<'games' | 'report' | 'sync'>('games');
  const [games, setGames] = createSignal<GameRecord[]>([]);
  const [search, setSearch] = createSignal('');
  const [sourceFilter, setSourceFilter] = createSignal('all');

  const [pendingDelete, setPendingDelete] = createSignal<{
    game: GameRecord;
    origin: HTMLElement | null;
  } | null>(null);

  const [lichessUser, setLichessUser] = createSignal(profile()?.lichessUsername ?? '');
  const [chesscomUser, setChesscomUser] = createSignal(profile()?.chesscomUsername ?? '');
  const [asOpponent, setAsOpponent] = createSignal(false);
  const [syncing, setSyncing] = createSignal(false);

  const [pgnText, setPgnText] = createSignal('');

  const [reportPlayer, setReportPlayer] = createSignal('');
  const [report, setReport] = createSignal<LocalReportCompat | null>(null);
  const [prepUser, setPrepUser] = createSignal('');
  const [prepPlatform, setPrepPlatform] = createSignal<'lichess' | 'chesscom'>('lichess');
  const [prepColorTab, setPrepColorTab] = createSignal<'asWhite' | 'asBlack'>('asWhite');
  const [prepReport, setPrepReport] = createSignal<OpponentPrepReport | null>(null);
  const [prepLoading, setPrepLoading] = createSignal(false);

  onMount(() => {
    onCleanup(() => {
      disposed = true;
      gamesAbort?.abort();
      reportAbort?.abort();
      prepAbort?.abort();
    });
  });

  const loadGames = async (queryText = search(), source = sourceFilter()) => {
    gamesAbort?.abort();
    const ac = new AbortController();
    gamesAbort = ac;
    try {
      const params = new URLSearchParams();
      if (queryText.trim()) {
        params.set('q', queryText.trim());
        params.set('search', queryText.trim());
      }
      if (source !== 'all') params.set('source', source);
      const res = await apiRequest<{ games: GameRecord[] }>(`/api/games?${params.toString()}`, {
        signal: ac.signal,
      });
      if (!disposed && !ac.signal.aborted) setGames(res.games);
    } catch (err) {
      if (!isAbortError(err)) {
        // ignore transient error
      }
    }
  };

  const loadReport = async (player?: string) => {
    reportAbort?.abort();
    const ac = new AbortController();
    reportAbort = ac;
    try {
      const trimmed = player?.trim() ?? '';
      const q = trimmed
        ? `?username=${encodeURIComponent(trimmed)}&player=${encodeURIComponent(trimmed)}`
        : '';
      const res = await apiRequest<LocalReportCompat>(`/api/games/report${q}`, { signal: ac.signal });
      if (!disposed && !ac.signal.aborted) setReport(res);
    } catch (err) {
      if (!isAbortError(err)) {
        // ignore transient error
      }
    }
  };

  const runOpponentPrep = async () => {
    const u = prepUser().trim();
    if (!u) return;
    prepAbort?.abort();
    const ac = new AbortController();
    prepAbort = ac;
    setPrepLoading(true);
    try {
      const res = await apiRequest<OpponentPrepReport>('/api/opponents/scout', {
        method: 'POST',
        signal: ac.signal,
        body: JSON.stringify({
          username: u,
          platform: prepPlatform(),
          max: 40,
        }),
      });
      if (disposed || ac.signal.aborted) return;
      setPrepReport(res);
      showToast(
        tr(
          `Report ready for ${res.username} (${res.gamesAnalyzed} games).`,
          `Preparación generada para ${res.username} (${res.gamesAnalyzed} partidas).`
        ),
        'ok'
      );
    } catch (err) {
      if (!isAbortError(err)) {
        showToast(
          err instanceof Error
            ? err.message
            : tr('Could not scout opponent.', 'No se pudo analizar al rival.'),
          'err'
        );
      }
    } finally {
      if (!disposed && !ac.signal.aborted) setPrepLoading(false);
    }
  };

  // Fetch games cleanly with debounce on search typing, immediate on source switch
  createEffect(() => {
    const q = search();
    const src = sourceFilter();
    const delay = q.trim() ? 200 : 0;
    const timer = window.setTimeout(() => {
      void loadGames(q, src);
    }, delay);
    onCleanup(() => window.clearTimeout(timer));
  });

  createEffect(() => {
    if (tab() === 'report') void loadReport(reportPlayer());
  });

  const syncLichess = async () => {
    if (!lichessUser().trim()) return;
    setSyncing(true);
    try {
      const res = await api.post<{ imported: number; total?: number; totalFetched?: number }>(
        '/api/games/sync/lichess',
        {
          username: lichessUser().trim(),
          max: 30,
          tagAsOpponent: asOpponent(),
        }
      );
      if (disposed) return;
      showToast(
        tr(
          `Lichess: imported ${res.imported} new games.`,
          `Lichess: ${res.imported} partidas nuevas importadas.`
        ),
        'ok'
      );
      await loadGames();
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : tr('Lichess sync failed.', 'Error sincronizando Lichess.'),
        'err'
      );
    } finally {
      if (!disposed) setSyncing(false);
    }
  };

  const syncChesscom = async () => {
    if (!chesscomUser().trim()) return;
    setSyncing(true);
    try {
      const res = await api.post<{ imported: number; total?: number; totalFetched?: number }>(
        '/api/games/sync/chesscom',
        {
          username: chesscomUser().trim(),
          max: 30,
          tagAsOpponent: asOpponent(),
        }
      );
      if (disposed) return;
      showToast(
        tr(
          `Chess.com: imported ${res.imported} new games.`,
          `Chess.com: ${res.imported} partidas nuevas importadas.`
        ),
        'ok'
      );
      await loadGames();
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : tr('Chess.com sync failed.', 'Error sincronizando Chess.com.'),
        'err'
      );
    } finally {
      if (!disposed) setSyncing(false);
    }
  };

  const importPgn = async () => {
    if (!pgnText().trim()) return;
    try {
      await api.post('/api/games', { source: 'pgn', pgn: pgnText().trim() });
      setPgnText('');
      showToast(tr('PGN saved to local library.', 'Partida PGN guardada.'), 'ok');
      await loadGames();
      setTab('games');
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : tr('Could not import PGN.', 'Error importando PGN.'),
        'err'
      );
    }
  };

  const whiteStats = () => report()?.asWhite ?? report()?.byColor?.white ?? { wins: 0, draws: 0, losses: 0 };
  const blackStats = () => report()?.asBlack ?? report()?.byColor?.black ?? { wins: 0, draws: 0, losses: 0 };
  const reportOpenings = () => report()?.openings ?? report()?.topOpenings ?? [];
  const reportAvgAcc = () => report()?.averageAccuracy ?? report()?.avgAccuracy ?? null;

  return (
    <div class="space-y-3">
      <DuPrettyTabs
        size="sm"
        ariaLabel={tr('Game library sections', 'Secciones de partidas')}
        value={tab()}
        onChange={setTab}
        options={[
          { id: 'games', label: tr('Local Games', 'Base local'), badge: games().length || undefined },
          {
            id: 'report',
            label: tr('Opponent Prep & Stats', 'Preparación rival y reporte'),
            icon: () => <BarChart3 class="h-3.5 w-3.5" aria-hidden="true" />,
          },
          {
            id: 'sync',
            label: tr('Import Games', 'Importar partidas'),
            icon: () => <CloudDownload class="h-3.5 w-3.5" aria-hidden="true" />,
          },
        ]}
      />

      <Show when={tab() === 'games'}>
        <div class="space-y-3">
          {/* Calm Tonal Search + Segmented Source Filter Pills (ZERO Native <select>!) */}
          <div class="flex flex-wrap items-center justify-between gap-2.5">
            <div class="relative min-w-[240px] flex-1 max-w-md">
              <Search
                class="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--text-muted)]"
                aria-hidden="true"
              />
              <input
                type="search"
                autocomplete="off"
                aria-label={tr('Search saved games', 'Buscar partidas guardadas')}
                value={search()}
                onInput={(e) => setSearch(e.currentTarget.value)}
                onKeyDown={(e) => e.key === 'Enter' && void loadGames()}
                placeholder={tr(
                  'Search player, ECO opening, or event…',
                  'Buscar jugador, apertura ECO o evento…'
                )}
                class="w-full h-9 rounded-[9px] bg-[var(--bg-surface)] ring-1 ring-inset ring-[var(--border-hairline)] pl-9 pr-3 text-[12.5px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] border-0 focus:ring-[var(--accent)] focus:outline-none transition-[box-shadow]"
              />
            </div>

            <fieldset
              aria-label={tr('Filter by source', 'Filtrar por origen')}
              class="inline-flex flex-wrap items-center gap-0.5 rounded-[9px] bg-[var(--bg-surface)] ring-1 ring-inset ring-[var(--border-hairline)] p-0.5 border-0 m-0 min-w-0"
            >
              <For each={SOURCE_FILTERS}>
                {(src) => {
                  const selected = () => sourceFilter() === src.id;
                  return (
                    <button
                      type="button"
                      aria-pressed={selected() ? 'true' : 'false'}
                      onClick={() => setSourceFilter(src.id)}
                      class={`h-7 rounded-[7px] px-2.5 text-[12px] font-medium cursor-pointer transition-[background-color,color,box-shadow,transform] duration-150 active:scale-[0.97] ${
                        selected()
                          ? 'bg-[var(--dc-active-bg)] text-[var(--text-primary)] ring-1 ring-inset ring-[var(--dc-active-border)]'
                          : 'bg-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {lang() === 'es' ? src.labelEs : src.labelEn}
                    </button>
                  );
                }}
              </For>
            </fieldset>
          </div>

          <Show
            when={games().length > 0}
            fallback={
              <div class="rounded-[14px] bg-[var(--bg-surface)] ring-1 ring-inset ring-[var(--border-hairline)] p-8 text-center space-y-1.5">
                <p class="text-[13.5px] font-medium text-[var(--text-secondary)] m-0">
                  {tr('No games saved locally yet.', 'Todavía no hay partidas en tu biblioteca local.')}
                </p>
                <p class="text-[12px] text-[var(--text-muted)] m-0">
                  {tr(
                    'Play a game or import public Lichess / Chess.com games from Import Games.',
                    'Juega una partida o importa tu historial público de Lichess / Chess.com en Importar.'
                  )}
                </p>
              </div>
            }
          >
            <div
              class="du-table-wrap rounded-[14px] bg-[var(--bg-surface)] ring-1 ring-inset ring-[var(--border-hairline)]"
              style={{ 'max-block-size': '560px', 'box-shadow': 'none' }}
            >
              <table class="du-table">
                <thead>
                  <tr>
                    <th>{tr('Date', 'Fecha')}</th>
                    <th>{tr('Players', 'Jugadores')}</th>
                    <th>{tr('Result', 'Resultado')}</th>
                    <th>{tr('Opening', 'Apertura')}</th>
                    <th>{tr('Accuracy', 'Precisión')}</th>
                    <th style={{ 'text-align': 'end' }}>{tr('Actions', 'Acciones')}</th>
                  </tr>
                </thead>
                <tbody>
                  <For each={games()}>
                    {(g) => (
                      <tr>
                        <td class="whitespace-nowrap tabular-nums text-[var(--text-secondary)]">{g.date}</td>
                        <th>
                          <div class="text-[13px] font-medium text-[var(--text-primary)]">
                            {g.white} {g.whiteElo ? `(${g.whiteElo})` : ''} vs {g.black}{' '}
                            {g.blackElo ? `(${g.blackElo})` : ''}
                          </div>
                          <div class="text-[11.5px] font-normal text-[var(--text-muted)]">
                            {g.event} {g.timeControl ? `· ${g.timeControl}` : ''}
                          </div>
                        </th>
                        <td class="text-[var(--accent)] tabular-nums font-semibold">{g.result}</td>
                        <td class="text-[var(--text-secondary)]">
                          <Show when={g.eco}>
                            <span class="mr-1.5 rounded-[5px] bg-[var(--bg-elevated)] px-1.5 py-0.5 text-[11px] font-semibold text-[var(--accent)]">
                              {g.eco}
                            </span>
                          </Show>
                          {g.openingName || tr('Unclassified', 'Sin clasificar')}
                        </td>
                        <td class="tabular-nums text-[var(--text-secondary)]">
                          {g.accuracyWhite !== null &&
                          g.accuracyWhite !== undefined &&
                          g.accuracyBlack !== null &&
                          g.accuracyBlack !== undefined
                            ? `${g.accuracyWhite}% / ${g.accuracyBlack}%`
                            : '—'}
                        </td>
                        <td class="whitespace-nowrap" style={{ 'text-align': 'end' }}>
                          <div class="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() =>
                                openInAnalysis({
                                  pgn: g.pgn,
                                  gameId: g.id,
                                  title: `${g.white} vs ${g.black}`,
                                  autoReview: g.accuracyWhite === null || g.accuracyWhite === undefined,
                                  newTab: true,
                                })
                              }
                              class="inline-flex h-7 items-center gap-1.5 rounded-[7px] bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] px-2.5 text-[12px] font-medium text-[var(--text-primary)] transition-[background-color,transform] duration-150 active:scale-[0.97] cursor-pointer"
                            >
                              <Microscope
                                class="h-3.5 w-3.5 text-[var(--text-secondary)]"
                                aria-hidden="true"
                              />
                              <span>{tr('Analyze', 'Analizar')}</span>
                            </button>
                            <button
                              type="button"
                              onClick={(e) => setPendingDelete({ game: g, origin: e.currentTarget })}
                              class="inline-flex h-7 w-7 items-center justify-center rounded-[7px] bg-transparent text-[var(--text-muted)] hover:bg-[var(--dc-err-hover)] hover:text-[var(--state-danger)] transition-colors cursor-pointer"
                              aria-label={tr('Delete game', 'Eliminar partida')}
                            >
                              <Trash2 class="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    )}
                  </For>
                </tbody>
              </table>
            </div>
          </Show>
        </div>
      </Show>

      <Show when={tab() === 'report'}>
        <div class="space-y-3.5">
          <section class="rounded-[14px] bg-[var(--bg-surface)] ring-1 ring-inset ring-[var(--border-hairline)] p-4 space-y-3.5">
            <h3 class="text-[14px] font-semibold text-[var(--text-primary)] flex items-center gap-2 m-0">
              <UserSearch class="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
              <span>{tr('Opponent Prep', 'Preparación contra rival')}</span>
            </h3>

            <div class="flex flex-wrap items-center gap-2">
              <input
                type="text"
                autocomplete="off"
                spellcheck={false}
                aria-label={tr('Public opponent username', 'Usuario público del rival')}
                value={prepUser()}
                onInput={(e) => setPrepUser(e.currentTarget.value)}
                onKeyDown={(e) => e.key === 'Enter' && void runOpponentPrep()}
                placeholder={tr('Public opponent username…', 'Usuario público del rival…')}
                class="min-w-[220px] flex-1 h-9 rounded-[9px] bg-[var(--bg-elevated)] px-3 text-[13px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] border-0 ring-1 ring-inset ring-transparent focus:ring-[var(--accent)] focus:outline-none"
              />
              <DuPrettyChoice
                ariaLabel={tr('Opponent platform', 'Plataforma del rival')}
                value={prepPlatform()}
                onChange={setPrepPlatform}
                options={[
                  { id: 'lichess', label: 'Lichess' },
                  { id: 'chesscom', label: 'Chess.com' },
                ]}
              />
              <button
                type="button"
                disabled={prepLoading()}
                onClick={() => void runOpponentPrep()}
                class={`inline-flex h-9 items-center rounded-[9px] px-3.5 text-[12.5px] font-semibold cursor-pointer transition-[filter,transform] duration-150 hover:brightness-105 active:scale-[0.98] disabled:opacity-50 ${
                  prepLoading() ? 'anim-shimmer-sweep' : ''
                }`}
                style={{
                  background: 'color-mix(in oklab, var(--accent) 90%, var(--bg-surface))',
                  color: 'var(--md-sys-color-on-primary)',
                }}
              >
                {prepLoading() ? tr('Scouting…', 'Perfilando…') : tr('Scout Opponent', 'Analizar rival')}
              </button>
            </div>

            <Show when={prepLoading()}>
              <DuMatrixThinking
                label={tr('Fetching games and building opening tree…', 'Construyendo árbol de aperturas…')}
              />
            </Show>

            <Show when={prepReport()}>
              {(pr) => {
                const breakdownList = () =>
                  prepColorTab() === 'asWhite'
                    ? (pr().openingBreakdown?.asWhite ?? [])
                    : (pr().openingBreakdown?.asBlack ?? []);
                const treeNodes = () =>
                  prepColorTab() === 'asWhite'
                    ? (pr().moveTree?.asWhite ?? [])
                    : (pr().moveTree?.asBlack ?? []);

                return (
                  <div class="space-y-3 pt-1">
                    <div class="flex flex-wrap items-center justify-between gap-2">
                      <div class="text-[13.5px] font-semibold text-[var(--text-primary)] tabular-nums">
                        {pr().username} ({pr().source ?? pr().platform}) · {pr().gamesAnalyzed}{' '}
                        {tr('games', 'partidas')}
                      </div>
                      <DuPrettyChoice
                        ariaLabel={tr('Opponent color', 'Color del rival')}
                        value={prepColorTab()}
                        onChange={setPrepColorTab}
                        options={[
                          { id: 'asWhite', label: tr('As White', 'Con Blancas') },
                          { id: 'asBlack', label: tr('As Black', 'Con Negras') },
                        ]}
                      />
                    </div>

                    <Show when={pr().recommendations.length > 0}>
                      <div class="rounded-[10px] bg-[var(--bg-elevated)] p-3 space-y-1.5">
                        <For each={pr().recommendations}>
                          {(rec) => (
                            <div class="text-[12px] text-[var(--text-secondary)] flex items-start gap-2">
                              <span class="text-[var(--accent)]">•</span>
                              <span>{rec}</span>
                            </div>
                          )}
                        </For>
                      </div>
                    </Show>

                    <div class="rounded-[10px] bg-[var(--bg-elevated)]/65 p-3.5 space-y-2.5">
                      <div class="text-[12.5px] font-semibold text-[var(--text-primary)]">
                        {tr('Opening breakdown', 'Desglose de aperturas')} (
                        {prepColorTab() === 'asWhite' ? tr('White', 'Blancas') : tr('Black', 'Negras')})
                      </div>
                      <Show
                        when={breakdownList().length > 0}
                        fallback={
                          <p class="text-[12px] text-[var(--text-muted)] m-0">
                            {tr(
                              'Not enough games with this color yet.',
                              'Sin suficientes partidas con este color.'
                            )}
                          </p>
                        }
                      >
                        <div class="space-y-1">
                          <div class="grid grid-cols-12 items-center gap-2 px-1 text-[11px] font-medium text-[var(--text-muted)]">
                            <span class="col-span-5">{tr('Opening', 'Apertura')}</span>
                            <span class="col-span-2 text-right">{tr('Games', 'Partidas')}</span>
                            <span class="col-span-4 text-center">{tr('W · D · L', 'V · E · D')}</span>
                            <span class="col-span-1 text-right">Elo</span>
                          </div>
                          <For each={breakdownList().slice(0, 8)}>
                            {(o) => (
                              <div
                                class="grid grid-cols-12 items-center gap-2 px-1 py-1 text-[12px]"
                                style={{
                                  'content-visibility': 'auto',
                                  'contain-intrinsic-size': 'auto 30px',
                                }}
                              >
                                <div class="col-span-5 truncate text-[var(--text-primary)]">
                                  <span class="mr-1.5 rounded-[5px] bg-[var(--bg-surface)] px-1.5 py-0.5 text-[10.5px] font-semibold text-[var(--accent)]">
                                    {o.eco}
                                  </span>
                                  <span>{o.name}</span>
                                </div>
                                <span class="col-span-2 text-right text-[var(--text-muted)] tabular-nums">
                                  {o.games} ({o.sharePct}%)
                                </span>
                                <div class="col-span-4">
                                  <WdlBar
                                    white={o.wins}
                                    draws={o.draws}
                                    black={o.losses}
                                    whitePct={o.winPct}
                                    drawPct={o.drawPct}
                                    blackPct={o.lossPct}
                                  />
                                </div>
                                <span class="col-span-1 text-right text-[var(--text-muted)] tabular-nums">
                                  {o.averageElo ?? '—'}
                                </span>
                              </div>
                            )}
                          </For>
                        </div>
                      </Show>
                    </div>

                    <Show when={treeNodes().length > 0}>
                      <div class="rounded-[10px] bg-[var(--bg-elevated)]/65 p-3.5 space-y-2.5">
                        <div class="flex items-center gap-1.5 text-[12.5px] font-semibold text-[var(--text-primary)]">
                          <GitBranch class="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
                          <span>{tr('Move-by-move opening tree', 'Árbol jugada a jugada')}</span>
                        </div>
                        <div class="space-y-1">
                          <For each={treeNodes().slice(0, 6)}>
                            {(node) => <OpponentMoveTreeRow node={node} notation={notation()} depth={0} />}
                          </For>
                        </div>
                      </div>
                    </Show>
                  </div>
                );
              }}
            </Show>
          </section>

          <div class="rounded-[14px] bg-[var(--bg-surface)] ring-1 ring-inset ring-[var(--border-hairline)] p-3.5">
            <div class="flex flex-wrap items-center gap-2">
              <input
                type="text"
                autocomplete="off"
                aria-label={tr('Filter local report by player', 'Filtrar reporte local por jugador')}
                value={reportPlayer()}
                onInput={(e) => setReportPlayer(e.currentTarget.value)}
                onKeyDown={(e) => e.key === 'Enter' && void loadReport(reportPlayer())}
                placeholder={tr(
                  'Filter local report by player name (blank = all)…',
                  'Filtrar reporte local por nombre (vacío = todas)…'
                )}
                class="min-w-[240px] flex-1 h-9 rounded-[9px] bg-[var(--bg-elevated)] px-3 text-[13px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] border-0 ring-1 ring-inset ring-transparent focus:ring-[var(--accent)] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => void loadReport(reportPlayer())}
                class="inline-flex h-9 items-center rounded-[9px] bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] px-3.5 text-[12.5px] font-medium text-[var(--text-primary)] transition-[background-color,transform] duration-150 active:scale-[0.97] cursor-pointer"
              >
                {tr('Refresh Report', 'Actualizar reporte')}
              </button>
            </div>
          </div>

          <Show when={report()}>
            {(rep) => (
              <div class="space-y-3">
                <div class="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div class="rounded-[14px] bg-[var(--bg-surface)] ring-1 ring-inset ring-[var(--border-hairline)] p-4 space-y-1">
                    <div class="text-[11.5px] font-medium text-[var(--text-muted)]">
                      {tr('Analyzed profile', 'Perfil analizado')}
                    </div>
                    <div class="text-[15px] font-semibold text-[var(--text-primary)] truncate">
                      {(() => {
                        const raw = (rep().playerLabel || profile()?.displayName || '').trim();
                        if (!raw || raw === 'Jugador' || raw === 'Player') {
                          return tr('Player', 'Jugador');
                        }
                        return raw;
                      })()}
                    </div>
                    <div class="text-[12px] text-[var(--text-secondary)] tabular-nums">
                      {rep().totalGames} {tr('games', 'partidas')} · {tr('Accuracy:', 'Precisión:')}{' '}
                      {reportAvgAcc() !== null ? `${reportAvgAcc()}%` : '—'}
                    </div>
                  </div>
                  <div class="rounded-[14px] bg-[var(--bg-surface)] ring-1 ring-inset ring-[var(--border-hairline)] p-4 space-y-1 tabular-nums">
                    <div class="text-[11.5px] font-medium text-[var(--text-muted)]">
                      {tr('As White (W / D / L)', 'Con Blancas (V / E / D)')}
                    </div>
                    <div class="text-[20px] font-semibold text-[var(--text-primary)]">
                      {whiteStats().wins} / {whiteStats().draws} / {whiteStats().losses}
                    </div>
                  </div>
                  <div class="rounded-[14px] bg-[var(--bg-surface)] ring-1 ring-inset ring-[var(--border-hairline)] p-4 space-y-1 tabular-nums">
                    <div class="text-[11.5px] font-medium text-[var(--text-muted)]">
                      {tr('As Black (W / D / L)', 'Con Negras (V / E / D)')}
                    </div>
                    <div class="text-[20px] font-semibold text-[var(--text-primary)]">
                      {blackStats().wins} / {blackStats().draws} / {blackStats().losses}
                    </div>
                  </div>
                </div>

                <div class="rounded-[14px] bg-[var(--bg-surface)] ring-1 ring-inset ring-[var(--border-hairline)] p-4 space-y-3">
                  <h3 class="text-[13px] font-semibold text-[var(--text-primary)] m-0">
                    {tr('Opening performance', 'Rendimiento por apertura')}
                  </h3>
                  <Show
                    when={reportOpenings().length > 0}
                    fallback={
                      <p class="text-[12px] text-[var(--text-muted)] m-0">
                        {tr(
                          'Not enough games yet for opening statistics.',
                          'Aún no hay suficientes partidas.'
                        )}
                      </p>
                    }
                  >
                    <div class="du-table-wrap rounded-[10px]" style={{ 'max-block-size': '360px' }}>
                      <table class="du-table tabular-nums">
                        <thead>
                          <tr>
                            <th>{tr('Color', 'Color')}</th>
                            <th>{tr('Opening', 'Apertura')}</th>
                            <th style={{ 'text-align': 'end' }}>{tr('Games', 'Partidas')}</th>
                            <th style={{ 'min-inline-size': '150px' }}>{tr('W · D · L', 'V · E · D')}</th>
                            <th style={{ 'text-align': 'end' }}>{tr('Score', 'Efectividad')}</th>
                          </tr>
                        </thead>
                        <tbody>
                          <For each={reportOpenings()}>
                            {(o) => (
                              <tr>
                                <td>
                                  {o.color === 'black'
                                    ? tr('Black', 'Negras')
                                    : o.color === 'white'
                                      ? tr('White', 'Blancas')
                                      : tr('Both', 'Mixto')}
                                </td>
                                <th>
                                  <span class="mr-1.5 rounded-[5px] bg-[var(--bg-elevated)] px-1.5 py-0.5 text-[11px] font-semibold text-[var(--accent)]">
                                    {o.eco}
                                  </span>
                                  {o.name}
                                </th>
                                <td style={{ 'text-align': 'end' }}>{o.games}</td>
                                <td>
                                  <WdlBar white={o.wins} draws={o.draws} black={o.losses} />
                                </td>
                                <td
                                  style={{
                                    'text-align': 'end',
                                    'font-weight': '600',
                                    color:
                                      o.scorePct >= 55
                                        ? 'var(--state-good)'
                                        : o.scorePct < 45
                                          ? 'var(--state-danger)'
                                          : undefined,
                                  }}
                                >
                                  {o.scorePct}%
                                </td>
                              </tr>
                            )}
                          </For>
                        </tbody>
                      </table>
                    </div>
                  </Show>
                </div>
              </div>
            )}
          </Show>
        </div>
      </Show>

      <Show when={tab() === 'sync'}>
        <div class="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div class="rounded-[14px] bg-[var(--bg-surface)] ring-1 ring-inset ring-[var(--border-hairline)] p-4 space-y-3.5">
            <h3 class="text-[14px] font-semibold text-[var(--text-primary)] m-0">
              {tr('Public Profile Sync', 'Sincronización directa')}
            </h3>
            <DuSwitch
              checked={asOpponent()}
              onChange={setAsOpponent}
              label={tr('Tag imported games as opponent prep', 'Etiquetar como partidas de un rival')}
            />

            <div class="space-y-1.5">
              <label class="block text-[11.5px] font-medium text-[var(--text-secondary)]" for="sync-lichess">
                Lichess.org
              </label>
              <div class="flex items-center gap-2">
                <input
                  id="sync-lichess"
                  type="text"
                  autocomplete="off"
                  spellcheck={false}
                  value={lichessUser()}
                  onInput={(e) => setLichessUser(e.currentTarget.value)}
                  onKeyDown={(e) => e.key === 'Enter' && void syncLichess()}
                  placeholder={tr('Lichess username…', 'Usuario en Lichess…')}
                  class="flex-1 h-9 rounded-[9px] bg-[var(--bg-elevated)] px-3 text-[13px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] border-0 ring-1 ring-inset ring-transparent focus:ring-[var(--accent)] focus:outline-none"
                />
                <button
                  type="button"
                  disabled={syncing()}
                  onClick={() => void syncLichess()}
                  class="inline-flex h-9 items-center rounded-[9px] px-3.5 text-[12.5px] font-semibold cursor-pointer transition-[filter,transform] duration-150 hover:brightness-105 active:scale-[0.98] disabled:opacity-50"
                  style={{
                    background: 'color-mix(in oklab, var(--accent) 90%, var(--bg-surface))',
                    color: 'var(--md-sys-color-on-primary)',
                  }}
                >
                  {tr('Import 30', 'Importar 30')}
                </button>
              </div>
            </div>

            <div class="space-y-1.5">
              <label class="block text-[11.5px] font-medium text-[var(--text-secondary)]" for="sync-chesscom">
                Chess.com
              </label>
              <div class="flex items-center gap-2">
                <input
                  id="sync-chesscom"
                  type="text"
                  autocomplete="off"
                  spellcheck={false}
                  value={chesscomUser()}
                  onInput={(e) => setChesscomUser(e.currentTarget.value)}
                  onKeyDown={(e) => e.key === 'Enter' && void syncChesscom()}
                  placeholder={tr('Chess.com username…', 'Usuario en Chess.com…')}
                  class="flex-1 h-9 rounded-[9px] bg-[var(--bg-elevated)] px-3 text-[13px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] border-0 ring-1 ring-inset ring-transparent focus:ring-[var(--accent)] focus:outline-none"
                />
                <button
                  type="button"
                  disabled={syncing()}
                  onClick={() => void syncChesscom()}
                  class="inline-flex h-9 items-center rounded-[9px] px-3.5 text-[12.5px] font-semibold cursor-pointer transition-[filter,transform] duration-150 hover:brightness-105 active:scale-[0.98] disabled:opacity-50"
                  style={{
                    background: 'color-mix(in oklab, var(--accent) 90%, var(--bg-surface))',
                    color: 'var(--md-sys-color-on-primary)',
                  }}
                >
                  {tr('Import 30', 'Importar 30')}
                </button>
              </div>
            </div>
          </div>

          <div class="rounded-[14px] bg-[var(--bg-surface)] ring-1 ring-inset ring-[var(--border-hairline)] p-4 space-y-3">
            <label class="block text-[14px] font-semibold text-[var(--text-primary)]" for="db-manual-pgn">
              {tr('Paste PGN', 'Pegar PGN')}
            </label>
            <textarea
              id="db-manual-pgn"
              rows={8}
              spellcheck={false}
              value={pgnText()}
              onInput={(e) => setPgnText(e.currentTarget.value)}
              placeholder={'[Event "Club Game"]\n1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5…'}
              class="w-full rounded-[10px] bg-[var(--bg-elevated)] p-3 text-[12.5px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] border-0 ring-1 ring-inset ring-transparent focus:ring-[var(--accent)] focus:outline-none resize-y"
              style={{ 'font-family': 'var(--app-mono-font)' }}
            />
            <button
              type="button"
              onClick={() => void importPgn()}
              class="inline-flex h-9 items-center justify-center gap-1.5 rounded-[9px] px-4 text-[13px] font-semibold cursor-pointer transition-[filter,transform] duration-150 hover:brightness-105 active:scale-[0.98]"
              style={{
                background: 'color-mix(in oklab, var(--accent) 90%, var(--bg-surface))',
                color: 'var(--md-sys-color-on-primary)',
              }}
            >
              <Plus class="h-4 w-4" aria-hidden="true" />
              <span>{tr('Save PGN to Library', 'Guardar PGN en biblioteca')}</span>
            </button>
          </div>
        </div>
      </Show>

      <DuModal
        open={Boolean(pendingDelete())}
        onClose={() => setPendingDelete(null)}
        originEl={pendingDelete()?.origin ?? null}
        variant="danger-pop"
        size="mini"
        title={tr('Delete game', 'Eliminar partida')}
      >
        <Show when={pendingDelete()}>
          {(target) => (
            <div class="d2-confirm-dialog">
              <div class="d2-confirm-copy">
                <h2 class="title-large on-surface-text">{tr('Delete this game?', '¿Eliminar partida?')}</h2>
                <p class="body-medium on-surface-variant-text">
                  <strong>{target().game.white}</strong> vs <strong>{target().game.black}</strong>{' '}
                  {tr('will be removed from your local database.', 'se borrará de tu base local.')}
                </p>
              </div>
              <div class="d2-confirm-actions">
                <button
                  type="button"
                  onClick={() => setPendingDelete(null)}
                  class="style-7 slim rounded surface-container"
                >
                  {tr('Cancel', 'Cancelar')}
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    const id = target().game.id;
                    setPendingDelete(null);
                    await api.delete(`/api/games/${id}`);
                    await loadGames();
                    showToast(tr('Game deleted.', 'Partida eliminada.'), 'info');
                  }}
                  class="style-7 slim rounded error-container on-error-container-text d2-danger-btn"
                >
                  {tr('Delete', 'Eliminar')}
                </button>
              </div>
            </div>
          )}
        </Show>
      </DuModal>
    </div>
  );
}
