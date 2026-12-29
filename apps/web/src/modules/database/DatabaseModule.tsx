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
import { createEffect, createSignal, For, Show } from 'solid-js';
import { WdlBar } from '../../components/board/WdlBar';
import {
  DuMatrixThinking,
  DuModal,
  DuPrettyChoice,
  DuPrettyDetails,
  DuPrettyTabs,
  DuSwitch,
  DuTiltCard,
} from '../../components/devand/DevandPrimitives';
import { api } from '../../lib/api';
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

function OpponentMoveTreeRow(props: { node: OpponentMoveNode; notation: 'es' | 'en'; depth: number }) {
  const moveLabel = () => {
    const moveNum = Math.ceil(props.node.ply / 2);
    const prefix = props.node.ply % 2 === 1 ? `${moveNum}. ` : `${moveNum}... `;
    return `${prefix}${formatSan(props.node.san, props.notation)}`;
  };

  return (
    <div style={{ 'padding-inline-start': `${props.depth * 14}px` }}>
      <Show
        when={props.node.children.length > 0}
        fallback={
          <div class="grid grid-cols-12 items-center gap-2 rounded-xl background px-3 py-2 text-xs">
            <span class="col-span-3 label-medium on-surface-text truncate">
              {moveLabel()}
              <Show when={props.node.eco}>
                <span class="ml-1.5 outline-text">{props.node.eco}</span>
              </Show>
            </span>
            <span class="col-span-2 text-right body-small outline-text tabular-nums">
              {props.node.games}p · {props.node.scorePct}%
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
            <span class="col-span-2 text-right body-small outline-text tabular-nums">
              {props.node.averageElo ?? '—'}
            </span>
          </div>
        }
      >
        <DuPrettyDetails
          open={props.depth === 0}
          summary={
            <div class="grid w-full grid-cols-12 items-center gap-2 pr-2">
              <span class="col-span-3 label-medium on-surface-text truncate">
                {moveLabel()}
                <Show when={props.node.eco}>
                  <span class="ml-1.5 outline-text">{props.node.eco}</span>
                </Show>
              </span>
              <span class="col-span-2 text-right body-small outline-text tabular-nums">
                {props.node.games}p · {props.node.scorePct}%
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
              <span class="col-span-2 text-right body-small outline-text tabular-nums">
                {props.node.averageElo ?? '—'}
              </span>
            </div>
          }
        >
          <div class="space-y-1.5 pt-1">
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
  const notation = () => profile()?.notation ?? 'es';
  const [tab, setTab] = createSignal<'games' | 'report' | 'sync'>('games');
  const [games, setGames] = createSignal<GameRecord[]>([]);
  const [search, setSearch] = createSignal('');
  const [sourceFilter, setSourceFilter] = createSignal('all');

  // Confirmación danger-pop de borrado de partida
  const [pendingDelete, setPendingDelete] = createSignal<{
    game: GameRecord;
    origin: HTMLElement | null;
  } | null>(null);

  // Sync Lichess / Chess.com
  const [lichessUser, setLichessUser] = createSignal(profile()?.lichessUsername ?? '');
  const [chesscomUser, setChesscomUser] = createSignal(profile()?.chesscomUsername ?? '');
  const [asOpponent, setAsOpponent] = createSignal(false);
  const [syncing, setSyncing] = createSignal(false);

  // Import PGN manual
  const [pgnText, setPgnText] = createSignal('');

  // Reporte local + Preparación de rival online (Opponent Scout)
  const [reportPlayer, setReportPlayer] = createSignal('');
  const [report, setReport] = createSignal<LocalReportCompat | null>(null);
  const [prepUser, setPrepUser] = createSignal('');
  const [prepPlatform, setPrepPlatform] = createSignal<'lichess' | 'chesscom'>('lichess');
  const [prepColorTab, setPrepColorTab] = createSignal<'asWhite' | 'asBlack'>('asWhite');
  const [prepReport, setPrepReport] = createSignal<OpponentPrepReport | null>(null);
  const [prepLoading, setPrepLoading] = createSignal(false);

  const loadGames = async () => {
    const params = new URLSearchParams();
    if (search().trim()) {
      params.set('q', search().trim());
      params.set('search', search().trim());
    }
    if (sourceFilter() !== 'all') params.set('source', sourceFilter());
    const res = await api.get<{ games: GameRecord[] }>(`/api/games?${params.toString()}`);
    setGames(res.games);
  };

  const loadReport = async (player?: string) => {
    const trimmed = player?.trim() ?? '';
    const q = trimmed ? `?username=${encodeURIComponent(trimmed)}&player=${encodeURIComponent(trimmed)}` : '';
    const res = await api.get<LocalReportCompat>(`/api/games/report${q}`);
    setReport(res);
  };

  const runOpponentPrep = async () => {
    const u = prepUser().trim();
    if (!u) return;
    setPrepLoading(true);
    try {
      const res = await api.post<OpponentPrepReport>('/api/opponents/scout', {
        username: u,
        platform: prepPlatform(),
        max: 40,
      });
      setPrepReport(res);
      showToast(`Preparación generada para ${res.username} (${res.gamesAnalyzed} partidas).`, 'ok');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo analizar al rival.', 'err');
    } finally {
      setPrepLoading(false);
    }
  };

  createEffect(() => {
    const _src = sourceFilter();
    void _src;
    void loadGames();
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
      showToast(
        `Lichess: ${res.imported} partidas nuevas importadas (de ${res.total ?? res.totalFetched ?? res.imported}).`,
        'ok'
      );
      await loadGames();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Error sincronizando Lichess.', 'err');
    } finally {
      setSyncing(false);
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
      showToast(
        `Chess.com: ${res.imported} partidas nuevas importadas (de ${res.total ?? res.totalFetched ?? res.imported}).`,
        'ok'
      );
      await loadGames();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Error sincronizando Chess.com.', 'err');
    } finally {
      setSyncing(false);
    }
  };

  const importPgn = async () => {
    if (!pgnText().trim()) return;
    try {
      await api.post('/api/games', { source: 'pgn', pgn: pgnText().trim() });
      setPgnText('');
      showToast('Partida PGN guardada y clasificada por ECO DuckDB.', 'ok');
      await loadGames();
      setTab('games');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Error importando PGN.', 'err');
    }
  };

  const whiteStats = () => report()?.asWhite ?? report()?.byColor?.white ?? { wins: 0, draws: 0, losses: 0 };
  const blackStats = () => report()?.asBlack ?? report()?.byColor?.black ?? { wins: 0, draws: 0, losses: 0 };
  const reportOpenings = () => report()?.openings ?? report()?.topOpenings ?? [];
  const reportAvgAcc = () => report()?.averageAccuracy ?? report()?.avgAccuracy ?? null;

  return (
    <div class="space-y-5">
      <DuPrettyTabs
        size="sm"
        ariaLabel="Secciones de base de partidas"
        value={tab()}
        onChange={setTab}
        options={[
          { id: 'games', label: 'Base local', badge: games().length },
          {
            id: 'report',
            label: 'Preparación rival y reporte',
            icon: () => <BarChart3 class="h-3.5 w-3.5" />,
          },
          {
            id: 'sync',
            label: 'Importar Lichess, Chess.com y PGN',
            icon: () => <CloudDownload class="h-3.5 w-3.5" />,
          },
        ]}
      />

      {/* LISTA DE PARTIDAS */}
      <Show when={tab() === 'games'}>
        <div class="space-y-4">
          <div class="flex flex-wrap items-center gap-2">
            <div class="d2-select-search min-w-[240px] flex-1">
              <input
                type="search"
                value={search()}
                onInput={(e) => setSearch(e.currentTarget.value)}
                onKeyDown={(e) => e.key === 'Enter' && void loadGames()}
                placeholder="Buscar jugador, apertura ECO o evento..."
                class="d2-select-search-input"
              />
              <span class="d2-select-search-ico" aria-hidden="true">
                <Search class="h-4 w-4" />
              </span>
            </div>

            <select
              value={sourceFilter()}
              aria-label="Filtrar partidas por origen"
              onChange={(e) => setSourceFilter(e.currentTarget.value)}
              class="du-custom-select"
              style={{ 'min-inline-size': '170px' }}
            >
              <option value="all">Todas las fuentes</option>
              <option value="sparring">Sparring local</option>
              <option value="tournament">Torneos locales</option>
              <option value="lichess">Lichess</option>
              <option value="chesscom">Chess.com</option>
              <option value="pgn">PGN importado</option>
            </select>

            <button
              type="button"
              onClick={() => void loadGames()}
              class="style-7 slim rounded surface-container anim-ripple"
            >
              Buscar
            </button>
          </div>

          <Show
            when={games().length > 0}
            fallback={
              <div class="content-box surface-container-low border-radius-24 padding-32 text-center gap-8">
                <p class="body-medium outline-text" style={{ margin: 0 }}>
                  Todavía no hay partidas en tu base local SQLite.
                </p>
                <p class="body-small on-surface-variant-text" style={{ margin: 0 }}>
                  Juega en <strong>Sparring</strong> o importa tus partidas públicas de{' '}
                  <strong>Lichess / Chess.com</strong> en la pestaña Importar.
                </p>
              </div>
            }
          >
            <div class="du-table-wrap" style={{ 'max-block-size': '560px' }}>
              <table class="du-table">
                <thead>
                  <tr>
                    <th>Fecha</th>
                    <th>Blancas vs. Negras</th>
                    <th>Resultado</th>
                    <th>Apertura (ECO)</th>
                    <th>Precisión</th>
                    <th style={{ 'text-align': 'end' }}>Acciones</th>
                  </tr>
                </thead>
                <tbody>
                  <For each={games()}>
                    {(g) => (
                      <tr>
                        <td class="whitespace-nowrap tabular-nums on-surface-variant-text">{g.date}</td>
                        <th>
                          <div class="label-large on-surface-text">
                            {g.white} {g.whiteElo ? `(${g.whiteElo})` : ''} vs {g.black}{' '}
                            {g.blackElo ? `(${g.blackElo})` : ''}
                          </div>
                          <div class="body-small outline-text">
                            {g.event} {g.timeControl ? `· ${g.timeControl}` : ''}
                          </div>
                        </th>
                        <td class="primary-text tabular-nums" style={{ 'font-weight': '600' }}>
                          {g.result}
                        </td>
                        <td class="on-surface-variant-text">
                          <Show when={g.eco}>
                            <span class="status-chip mr-1.5" data-tone="primary">
                              {g.eco}
                            </span>
                          </Show>
                          {g.openingName || 'Sin clasificar'}
                        </td>
                        <td class="tabular-nums on-surface-variant-text">
                          {g.accuracyWhite !== null &&
                          g.accuracyWhite !== undefined &&
                          g.accuracyBlack !== null &&
                          g.accuracyBlack !== undefined
                            ? `${g.accuracyWhite}% / ${g.accuracyBlack}%`
                            : 'Sin revisar'}
                        </td>
                        <td class="whitespace-nowrap" style={{ 'text-align': 'end' }}>
                          <div class="inline-flex items-center gap-1.5">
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
                              class="style-7 slim rounded surface-container anim-ripple"
                            >
                              <Microscope class="h-3.5 w-3.5" />
                              <span>Analizar</span>
                            </button>
                            <button
                              type="button"
                              onClick={(e) => setPendingDelete({ game: g, origin: e.currentTarget })}
                              class="style-7 for-icon small rounded clear error-text"
                              aria-label="Eliminar partida"
                            >
                              <Trash2 class="h-3.5 w-3.5" />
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

      {/* REPORTE LOCAL Y PREPARACIÓN DE RIVALES (ÁRBOL DE JUGADAS + BARRAS W/D/L) */}
      <Show when={tab() === 'report'}>
        <div class="space-y-6">
          <section class="content-box surface-container-low border-radius-24 padding-20 gap-16">
            <div>
              <h3 class="title-medium on-surface-text flex items-center gap-2" style={{ margin: 0 }}>
                <UserSearch class="h-4 w-4 primary-text" />
                Preparación contra rival (Lichess, Chess.com o base local)
              </h3>
              <p class="body-small on-surface-variant-text mt-1" style={{ margin: 0 }}>
                Perfilamiento por apertura con barras horizontales V/E/D, Elo promedio y árbol de jugadas de
                hasta 4 medias jugadas para detectar fugas de puntos.
              </p>
            </div>

            <div class="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={prepUser()}
                onInput={(e) => setPrepUser(e.currentTarget.value)}
                onKeyDown={(e) => e.key === 'Enter' && void runOpponentPrep()}
                placeholder="Usuario público del rival..."
                class="style-2 min-w-[220px] flex-1"
              />
              <DuPrettyChoice
                ariaLabel="Plataforma del rival"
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
                class={`style-7 slim rounded primary-container on-primary-container-text variant-bright anim-ripple ${
                  prepLoading() ? 'anim-shimmer-sweep' : ''
                }`}
              >
                {prepLoading() ? 'Perfilando rival...' : 'Analizar rival'}
              </button>
            </div>

            <Show when={prepLoading()}>
              <DuMatrixThinking label="Descargando historial y construyendo árbol de aperturas..." />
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
                  <div class="space-y-4 pt-2 animation-spring-pop">
                    <div class="flex flex-wrap items-center justify-between gap-2">
                      <div class="title-small on-surface-text">
                        Dossier: {pr().username} ({pr().source ?? pr().platform}) · {pr().gamesAnalyzed}{' '}
                        partidas
                      </div>
                      <DuPrettyChoice
                        ariaLabel="Color del rival"
                        value={prepColorTab()}
                        onChange={setPrepColorTab}
                        options={[
                          { id: 'asWhite', label: 'Con Blancas' },
                          { id: 'asBlack', label: 'Con Negras' },
                        ]}
                      />
                    </div>

                    <Show when={pr().recommendations.length > 0}>
                      <div class="content-box background border-radius-16 padding-12 gap-6">
                        <For each={pr().recommendations}>
                          {(rec) => (
                            <div class="body-small on-surface-variant-text flex items-start gap-2">
                              <span class="primary-text">•</span>
                              <span>{rec}</span>
                            </div>
                          )}
                        </For>
                      </div>
                    </Show>

                    {/* Desglose de aperturas con barras horizontales W/D/L */}
                    <div class="content-box background border-radius-16 padding-16 gap-10">
                      <div class="label-large on-surface-text">
                        Desglose de aperturas ({prepColorTab() === 'asWhite' ? 'Blancas' : 'Negras'})
                      </div>
                      <Show
                        when={breakdownList().length > 0}
                        fallback={
                          <p class="body-small outline-text" style={{ margin: 0 }}>
                            Sin suficientes partidas con este color para desglose.
                          </p>
                        }
                      >
                        <div class="space-y-2">
                          <div class="grid grid-cols-12 items-center gap-2 px-1 body-small outline-text">
                            <span class="col-span-5">Apertura</span>
                            <span class="col-span-2 text-right">Partidas</span>
                            <span class="col-span-4 text-center">V · E · D</span>
                            <span class="col-span-1 text-right">Elo</span>
                          </div>
                          <For each={breakdownList().slice(0, 8)}>
                            {(o) => (
                              <div class="grid grid-cols-12 items-center gap-2 px-1 py-1 text-xs">
                                <div class="col-span-5 truncate on-surface-text">
                                  <span class="status-chip mr-1.5" data-tone="primary">
                                    {o.eco}
                                  </span>
                                  <span>{o.name}</span>
                                </div>
                                <span class="col-span-2 text-right outline-text tabular-nums">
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
                                <span class="col-span-1 text-right outline-text tabular-nums">
                                  {o.averageElo ?? '—'}
                                </span>
                              </div>
                            )}
                          </For>
                        </div>
                      </Show>
                    </div>

                    {/* Árbol jugada por jugada (hasta 4 plies) */}
                    <Show when={treeNodes().length > 0}>
                      <div class="content-box background border-radius-16 padding-16 gap-10">
                        <div class="simple-container align-center gap-6 label-large on-surface-text">
                          <GitBranch class="h-4 w-4 primary-text" />
                          <span>
                            Árbol de aperturas jugada a jugada (
                            {prepColorTab() === 'asWhite' ? 'Blancas' : 'Negras'})
                          </span>
                        </div>
                        <div class="space-y-1.5">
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

          <div class="content-box surface-container-low border-radius-20 padding-16">
            <div class="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={reportPlayer()}
                onInput={(e) => setReportPlayer(e.currentTarget.value)}
                placeholder="Déjalo vacío para tu reporte local propio, o filtra por nombre..."
                class="style-2 min-w-[240px] flex-1"
              />
              <button
                type="button"
                onClick={() => void loadReport(reportPlayer())}
                class="style-7 slim rounded surface-container anim-ripple"
              >
                Actualizar reporte local
              </button>
            </div>
          </div>

          <Show when={report()}>
            {(rep) => (
              <div class="space-y-4">
                <div class="grid grid-cols-1 gap-4 sm:grid-cols-3">
                  <DuTiltCard class="padding-20">
                    <div class="label-small outline-text">Perfil analizado</div>
                    <div class="title-large on-surface-text mt-1">
                      {rep().playerLabel || profile()?.displayName || 'Tu base local'}
                    </div>
                    <div class="body-small on-surface-variant-text tabular-nums mt-1">
                      {rep().totalGames} partidas · Precisión:{' '}
                      {reportAvgAcc() !== null ? `${reportAvgAcc()}%` : 'Pendiente'}
                    </div>
                  </DuTiltCard>
                  <DuTiltCard class="padding-20 tabular-nums">
                    <div class="label-small outline-text">Con Blancas (V / E / D)</div>
                    <div class="headline-small on-surface-text mt-1">
                      {whiteStats().wins} / {whiteStats().draws} / {whiteStats().losses}
                    </div>
                  </DuTiltCard>
                  <DuTiltCard class="padding-20 tabular-nums">
                    <div class="label-small outline-text">Con Negras (V / E / D)</div>
                    <div class="headline-small on-surface-text mt-1">
                      {blackStats().wins} / {blackStats().draws} / {blackStats().losses}
                    </div>
                  </DuTiltCard>
                </div>

                <div class="content-box surface-container-low border-radius-24 padding-20 gap-12">
                  <h3 class="title-small on-surface-text" style={{ margin: 0 }}>
                    Rendimiento por apertura en tu base local
                  </h3>
                  <Show
                    when={reportOpenings().length > 0}
                    fallback={
                      <p class="body-small outline-text" style={{ margin: 0 }}>
                        Aún no hay suficientes partidas para estadísticas de apertura.
                      </p>
                    }
                  >
                    <div class="du-table-wrap" style={{ 'max-block-size': '360px' }}>
                      <table class="du-table tabular-nums">
                        <thead>
                          <tr>
                            <th>Color</th>
                            <th>Apertura</th>
                            <th style={{ 'text-align': 'end' }}>Partidas</th>
                            <th style={{ 'min-inline-size': '150px' }}>V · E · D</th>
                            <th style={{ 'text-align': 'end' }}>Efectividad</th>
                          </tr>
                        </thead>
                        <tbody>
                          <For each={reportOpenings()}>
                            {(o) => (
                              <tr>
                                <td>
                                  {o.color === 'black' ? 'Negras' : o.color === 'white' ? 'Blancas' : 'Mixto'}
                                </td>
                                <th>
                                  <span class="status-chip mr-1.5" data-tone="primary">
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
                                        ? 'var(--md-sys-color-success)'
                                        : o.scorePct < 45
                                          ? 'var(--md-sys-color-error)'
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

      {/* IMPORTAR LICHESS / CHESS.COM / PGN */}
      <Show when={tab() === 'sync'}>
        <div class="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div class="content-box surface-container-low border-radius-24 padding-20 gap-16">
            <h3 class="title-medium on-surface-text" style={{ margin: 0 }}>
              Sincronización directa (APIs públicas, sin contraseñas)
            </h3>
            <DuSwitch
              checked={asOpponent()}
              onChange={setAsOpponent}
              label="Etiquetar como partidas de un rival para preparación"
            />

            <div class="du-field-group">
              <label class="du-field-label" for="sync-lichess">
                Lichess.org
              </label>
              <div class="simple-container gap-8">
                <input
                  id="sync-lichess"
                  type="text"
                  value={lichessUser()}
                  onInput={(e) => setLichessUser(e.currentTarget.value)}
                  placeholder="Usuario en Lichess"
                  class="style-2 flex-1"
                />
                <button
                  type="button"
                  disabled={syncing()}
                  onClick={() => void syncLichess()}
                  class="style-7 slim rounded primary-container on-primary-container-text variant-bright anim-ripple"
                >
                  Importar 30
                </button>
              </div>
            </div>

            <div class="du-field-group">
              <label class="du-field-label" for="sync-chesscom">
                Chess.com
              </label>
              <div class="simple-container gap-8">
                <input
                  id="sync-chesscom"
                  type="text"
                  value={chesscomUser()}
                  onInput={(e) => setChesscomUser(e.currentTarget.value)}
                  placeholder="Usuario en Chess.com"
                  class="style-2 flex-1"
                />
                <button
                  type="button"
                  disabled={syncing()}
                  onClick={() => void syncChesscom()}
                  class="style-7 slim rounded primary-container on-primary-container-text variant-bright anim-ripple"
                >
                  Importar 30
                </button>
              </div>
            </div>
          </div>

          <div class="content-box surface-container-low border-radius-24 padding-20 gap-12">
            <h3 class="title-medium on-surface-text" style={{ margin: 0 }}>
              Importar partida PGN manual
            </h3>
            <textarea
              rows={8}
              value={pgnText()}
              onInput={(e) => setPgnText(e.currentTarget.value)}
              placeholder='[Event "Torneo CDMX"]\n1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 ...'
              class="style-2 du-autogrow full-width"
            />
            <button
              type="button"
              onClick={() => void importPgn()}
              class="style-7 rounded primary-container on-primary-container-text variant-bright anim-ripple"
            >
              <Plus class="h-4 w-4" />
              <span>Guardar PGN en base local</span>
            </button>
          </div>
        </div>
      </Show>

      {/* Modal danger-pop de confirmación al eliminar partida */}
      <DuModal
        open={Boolean(pendingDelete())}
        onClose={() => setPendingDelete(null)}
        originEl={pendingDelete()?.origin ?? null}
        variant="danger-pop"
        size="mini"
        title="Eliminar partida"
      >
        <Show when={pendingDelete()}>
          {(target) => (
            <div class="d2-confirm-dialog">
              <div class="d2-confirm-copy">
                <h2 class="title-large on-surface-text">¿Eliminar partida?</h2>
                <p class="body-medium on-surface-variant-text">
                  Se borrará <strong>{target().game.white}</strong> vs <strong>{target().game.black}</strong>{' '}
                  de tu base SQLite local.
                </p>
              </div>
              <div class="d2-confirm-actions">
                <button
                  type="button"
                  onClick={() => setPendingDelete(null)}
                  class="style-7 slim rounded surface-container"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    const id = target().game.id;
                    setPendingDelete(null);
                    await api.delete(`/api/games/${id}`);
                    await loadGames();
                    showToast('Partida eliminada.', 'info');
                  }}
                  class="style-7 slim rounded error-container on-error-container-text d2-danger-btn"
                >
                  Eliminar
                </button>
              </div>
            </div>
          )}
        </Show>
      </DuModal>
    </div>
  );
}
