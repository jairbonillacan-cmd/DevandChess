import {
  describeIntervalEs,
  type EcoOpening,
  type FsrsCardRecord,
  type FsrsGrade,
  formatSan,
  type OpeningExplorerResult,
  type RepertoireNode,
  type RepertoireRecord,
  uciToSan,
} from '@escaque/shared';
import { Chess } from 'chess.js';
import { BookMarked, CheckCircle2, Compass, Play, Plus, Search, Trash2, XCircle } from 'lucide-solid';
import { createEffect, createMemo, createSignal, For, onCleanup, onMount, Show } from 'solid-js';
import { type BoardArrow, ChessboardSolid } from '../../components/board/ChessboardSolid';
import { WdlBar } from '../../components/board/WdlBar';
import { DuPrettyChoice, DuPrettyDetails, DuPrettyTabs } from '../../components/devand/DevandPrimitives';
import { api } from '../../lib/api';
import { lang, localeTag, tr } from '../../lib/i18n';
import { playChessSound } from '../../lib/sound';
import { boardPrefs, openInAnalysis, profile, showToast } from '../../store/appStore';

interface ExplorerCompat extends OpeningExplorerResult {
  offline?: boolean;
  opening?: { eco: string; name: string };
}

const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

export function OpeningsModule() {
  const notation = () => profile()?.notation ?? 'en';
  const soundOn = () => boardPrefs().soundEnabled;

  let disposed = false;

  const [tab, setTab] = createSignal<'repertoires' | 'drill' | 'explorer'>('repertoires');
  const [repertoires, setRepertoires] = createSignal<RepertoireRecord[]>([]);
  const [selectedRepId, setSelectedRepId] = createSignal('');
  const [activeRep, setActiveRep] = createSignal<RepertoireRecord | null>(null);
  const [nodes, setNodes] = createSignal<RepertoireNode[]>([]);
  const [currentNodeId, setCurrentNodeId] = createSignal('');
  const [nodeComment, setNodeComment] = createSignal('');

  const [newRepName, setNewRepName] = createSignal('');
  const [newRepColor, setNewRepColor] = createSignal<'white' | 'black'>('white');

  const [drillCards, setDrillCards] = createSignal<FsrsCardRecord[]>([]);
  const [drillIdx, setDrillIdx] = createSignal(0);
  const [drillFen, setDrillFen] = createSignal(START_FEN);
  const [drillStatus, setDrillStatus] = createSignal<'solving' | 'wrong' | 'solved'>('solving');
  const [drillHint, setDrillHint] = createSignal<BoardArrow[]>([]);

  const [expFen, setExpFen] = createSignal(START_FEN);
  const [expSource, setExpSource] = createSignal<'lichess' | 'masters'>('lichess');
  const [expData, setExpData] = createSignal<ExplorerCompat | null>(null);
  const [ecoSearch, setEcoSearch] = createSignal('');
  const [ecoResults, setEcoResults] = createSignal<EcoOpening[]>([]);

  const loadRepertoires = async () => {
    try {
      const res = await api.get<{ repertoires: RepertoireRecord[] }>('/api/repertoires');
      if (disposed) return;
      setRepertoires(res.repertoires);
      if (!selectedRepId() && res.repertoires[0]) {
        setSelectedRepId(res.repertoires[0].id);
      }
    } catch {
      // ignore
    }
  };

  const loadRepertoireTree = async (id: string) => {
    if (!id) return;
    try {
      const res = await api.get<{ repertoire: RepertoireRecord; nodes: RepertoireNode[] }>(
        `/api/repertoires/${id}`
      );
      if (disposed) return;
      setActiveRep(res.repertoire);
      setNodes(res.nodes);
      const root = res.nodes.find((n) => n.parentId === null) ?? res.nodes[0];
      if (root) {
        setCurrentNodeId(root.id);
        setNodeComment(root.comment);
      }
    } catch {
      // ignore
    }
  };

  onMount(() => {
    void loadRepertoires();
    onCleanup(() => {
      disposed = true;
    });
  });

  createEffect(() => {
    const id = selectedRepId();
    if (id) void loadRepertoireTree(id);
  });

  createEffect(() => {
    if (tab() !== 'explorer') return;
    const fen = expFen();
    const src = expSource();
    let active = true;
    void api
      .get<ExplorerCompat>(`/api/explorer?fen=${encodeURIComponent(fen)}&source=${src}`)
      .then((d) => {
        if (active && !disposed) setExpData(d);
      })
      .catch(() => {});
    onCleanup(() => {
      active = false;
    });
  });

  createEffect(() => {
    if (tab() !== 'explorer') return;
    const q = ecoSearch();
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      try {
        const res = await api.get<{ openings: EcoOpening[] }>(
          `/api/openings/eco/search?q=${encodeURIComponent(q)}&limit=20`
        );
        if (!cancelled && !disposed) setEcoResults(res.openings);
      } catch {
        // ignore search error
      }
    }, 180);
    onCleanup(() => {
      cancelled = true;
      window.clearTimeout(timer);
    });
  });

  const currentNode = createMemo(() => nodes().find((n) => n.id === currentNodeId()) ?? nodes()[0]);
  const childrenOfCurrent = createMemo(() => {
    const cur = currentNode();
    if (!cur) return [];
    return nodes().filter((n) => n.parentId === cur.id);
  });

  const treeArrows = createMemo<BoardArrow[]>(() =>
    childrenOfCurrent()
      .slice(0, 3)
      .map((c) => ({
        from: (c.moveUci ?? 'e2e4').slice(0, 2),
        to: (c.moveUci ?? 'e2e4').slice(2, 4),
        brush: c.isMainline ? ('green' as const) : ('blue' as const),
      }))
  );

  const pathToCurrent = createMemo(() => {
    const map = new Map(nodes().map((n) => [n.id, n]));
    const chain: RepertoireNode[] = [];
    let cur: RepertoireNode | undefined = currentNode();
    while (cur) {
      chain.unshift(cur);
      cur = cur.parentId ? map.get(cur.parentId) : undefined;
    }
    return chain;
  });

  const handleTreeBoardMove = async (from: string, to: string, promotion?: string) => {
    const rep = activeRep();
    const cur = currentNode();
    if (!rep || !cur) return;

    const uci = `${from}${to}${promotion ?? ''}`;
    const existing = childrenOfCurrent().find((c) => c.moveUci === uci);
    if (existing) {
      setCurrentNodeId(existing.id);
      setNodeComment(existing.comment);
      playChessSound('move', soundOn());
      return;
    }

    const chess = new Chess(cur.fen);
    const mv = chess.move({ from, to, promotion: promotion ?? 'q' });
    if (!mv) return;

    const res = await api.post<{ id: string }>(`/api/repertoires/${rep.id}/nodes`, {
      parentId: cur.id,
      fen: chess.fen(),
      moveUci: uci,
      moveSan: mv.san,
      ply: cur.ply + 1,
      comment: nodeComment(),
      createFsrsCard: true,
    });
    if (disposed) return;
    playChessSound('move', soundOn());
    await loadRepertoireTree(rep.id);
    setCurrentNodeId(res.id);
    showToast(tr('Move added to repertoire and scheduled in FSRS.', 'Jugada añadida al repertorio.'), 'ok');
  };

  const startDrill = async (repId: string, all = false) => {
    const res = await api.get<{ cards: FsrsCardRecord[] }>(
      `/api/repertoires/${repId}/drill${all ? '?all=1' : ''}`
    );
    if (disposed) return;
    let cards = res.cards;
    if (cards.length === 0 && !all) {
      const fallback = await api.get<{ cards: FsrsCardRecord[] }>(`/api/repertoires/${repId}/drill?all=1`);
      if (disposed) return;
      cards = fallback.cards;
      if (cards.length > 0) {
        showToast(
          tr('All caught up. Loading full repertoire drill.', 'Al día en FSRS; cargando repaso completo.'),
          'info'
        );
      }
    }
    setDrillCards(cards);
    setDrillIdx(0);
    setDrillStatus('solving');
    setDrillHint([]);
    if (cards[0]) setDrillFen(cards[0].fen);
    setTab('drill');
  };

  const handleDrillMove = (from: string, to: string, promotion?: string) => {
    const card = drillCards()[drillIdx()];
    if (!card || drillStatus() === 'solved') return;
    const uci = `${from}${to}${promotion ?? ''}`;
    const expected = card.solutionUci[0] ?? '';
    const chess = new Chess(drillFen());
    const mv = chess.move({ from, to, promotion: promotion ?? 'q' });
    if (!mv) return;

    if (uci === expected || uci.slice(0, 4) === expected.slice(0, 4)) {
      setDrillFen(chess.fen());
      setDrillStatus('solved');
      setDrillHint([]);
      playChessSound('correct', soundOn());
    } else {
      setDrillStatus('wrong');
      playChessSound('wrong', soundOn());
      setDrillHint([{ from: expected.slice(0, 2), to: expected.slice(2, 4), brush: 'yellow' }]);
    }
  };

  const submitDrillGrade = async (grade: FsrsGrade) => {
    const card = drillCards()[drillIdx()];
    if (!card) return;
    const res = await api.post<{ card: FsrsCardRecord }>(`/api/fsrs/${card.id}/review`, { grade });
    const days = res.card.scheduledDays;
    showToast(
      tr(
        days <= 0 ? 'Scheduled for today' : `Scheduled in ${days}d`,
        `Programado para: ${describeIntervalEs(days)}`
      ),
      'ok'
    );
    const next = drillIdx() + 1;
    if (next < drillCards().length) {
      setDrillIdx(next);
      setDrillFen(drillCards()[next].fen);
      setDrillStatus('solving');
      setDrillHint([]);
    } else {
      showToast(tr('Repertoire drill complete.', 'Sesión de repertorio completada.'), 'ok');
      await loadRepertoires();
      setTab('repertoires');
    }
  };

  const createRepertoire = async () => {
    if (!newRepName().trim()) return;
    const res = await api.post<{ id: string }>('/api/repertoires', {
      name: newRepName().trim(),
      color: newRepColor(),
      description: tr('Personal repertoire', 'Repertorio personalizado'),
    });
    setNewRepName('');
    await loadRepertoires();
    setSelectedRepId(res.id);
    showToast(tr('Repertoire created.', 'Repertorio creado.'), 'ok');
  };

  const activeDrillCard = () => drillCards()[drillIdx()];

  return (
    <div class="space-y-3.5">
      <div class="flex flex-wrap items-center justify-between gap-2.5">
        <DuPrettyTabs
          size="sm"
          ariaLabel={tr('Openings sections', 'Secciones de aperturas')}
          value={tab()}
          onChange={(next) =>
            next === 'drill' && drillCards().length === 0 && selectedRepId()
              ? void startDrill(selectedRepId())
              : setTab(next)
          }
          options={[
            { id: 'repertoires', label: tr('My Repertoires', 'Mis repertorios') },
            { id: 'drill', label: tr('FSRS Drill', 'Practicar FSRS') },
            { id: 'explorer', label: tr('ECO & Explorer', 'Explorador ECO') },
          ]}
        />
      </div>

      {/* TAB 1: REPERTOIRES */}
      <Show when={tab() === 'repertoires'}>
        <div class="grid grid-cols-1 items-start gap-5 xl:grid-cols-12">
          <div class="space-y-3 xl:col-span-3">
            <div class="content-box surface-container-low rounded-[14px] border border-[var(--border-hairline)] p-3 gap-2.5 overflow-hidden">
              <div class="label-large on-surface-text">{tr('Repertoires', 'Repertorios')}</div>
              <div class="space-y-1.5 min-w-0">
                <For each={repertoires()}>
                  {(r) => {
                    const active = () => r.id === selectedRepId();
                    return (
                      <div
                        class={`min-w-0 overflow-hidden rounded-xl border border-[var(--border-hairline)] p-2.5 space-y-1.5 ${
                          active() ? 'surface-container-highest' : 'background'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => setSelectedRepId(r.id)}
                          class="flex w-full min-w-0 items-center justify-between gap-2 text-left cursor-pointer"
                          style={{
                            border: 'none',
                            background: 'transparent',
                            padding: 0,
                          }}
                        >
                          <span class="flex min-w-0 flex-1 items-center gap-2 overflow-hidden">
                            <span
                              class="inline-block h-2.5 w-2.5 shrink-0 rounded-full border border-[var(--border-strong)]"
                              style={{
                                background: r.color === 'white' ? '#f4f2ec' : '#1f2329',
                              }}
                              aria-hidden="true"
                            />
                            <span class="block min-w-0 flex-1 truncate label-medium on-surface-text">
                              {r.name}
                            </span>
                          </span>
                          <span class="du-badge shrink-0 tabular-nums">{r.dueCount ?? 0}</span>
                        </button>
                        <div class="flex min-w-0 items-center justify-between gap-2 body-small outline-text">
                          <span class="truncate tabular-nums">
                            {r.nodeCount ?? 0} {tr('positions', 'posiciones')}
                          </span>
                          <button
                            type="button"
                            onClick={() => void startDrill(r.id)}
                            class="style-7 slim rounded clear primary-text shrink-0"
                            style={{ padding: '3px 8px' }}
                          >
                            <Play class="h-3 w-3" aria-hidden="true" />
                            <span>{tr('Drill', 'Practicar')}</span>
                          </button>
                        </div>
                      </div>
                    );
                  }}
                </For>
              </div>
            </div>

            <div class="content-box surface-container-low rounded-[14px] border border-[var(--border-hairline)] p-3 gap-2.5">
              <div class="label-large on-surface-text">{tr('New repertoire', 'Nuevo repertorio')}</div>
              <input
                type="text"
                autocomplete="off"
                aria-label={tr('New repertoire name', 'Nombre del nuevo repertorio')}
                value={newRepName()}
                onInput={(e) => setNewRepName(e.currentTarget.value)}
                onKeyDown={(e) => e.key === 'Enter' && void createRepertoire()}
                placeholder={tr('e.g. Sicilian Dragon…', 'Ej. Siciliana Dragón…')}
                class="style-2 full-width"
              />
              <div class="simple-container gap-8">
                <select
                  aria-label={tr('Repertoire side', 'Color del repertorio')}
                  value={newRepColor()}
                  onChange={(e) => setNewRepColor(e.currentTarget.value as 'white' | 'black')}
                  class="du-custom-select"
                  style={{ 'min-inline-size': '104px' }}
                >
                  <option value="white">{tr('White', 'Blancas')}</option>
                  <option value="black">{tr('Black', 'Negras')}</option>
                </select>
                <button
                  type="button"
                  onClick={() => void createRepertoire()}
                  class="style-7 slim rounded primary-container on-primary-container-text variant-bright flex-1 anim-ripple"
                >
                  <Plus class="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{tr('Create', 'Crear')}</span>
                </button>
              </div>
            </div>
          </div>

          <div class="flex justify-center xl:col-span-5">
            <ChessboardSolid
              fen={currentNode()?.fen ?? START_FEN}
              orientation={activeRep()?.color ?? 'white'}
              arrows={treeArrows()}
              onMove={(f, t, p) => void handleTreeBoardMove(f, t, p)}
              maxWidth={520}
            />
          </div>

          <div class="content-box surface-container-low rounded-[14px] border border-[var(--border-hairline)] p-4 gap-3.5 xl:col-span-4">
            <Show when={activeRep()}>
              {(rep) => (
                <>
                  <div class="simple-container justify-between align-start gap-8">
                    <div class="min-w-0">
                      <h3 class="title-small on-surface-text truncate" style={{ margin: 0 }}>
                        {rep().name}
                      </h3>
                      <Show when={rep().description}>
                        <p class="body-small on-surface-variant-text mt-0.5" style={{ margin: 0 }}>
                          {rep().description}
                        </p>
                      </Show>
                    </div>
                    <Show
                      when={
                        !rep().id.startsWith('rep-italiana') &&
                        !rep().id.startsWith('rep-londres') &&
                        !rep().id.startsWith('rep-carokann') &&
                        !rep().id.startsWith('rep-gdd')
                      }
                    >
                      <button
                        type="button"
                        onClick={async () => {
                          await api.delete(`/api/repertoires/${rep().id}`);
                          setSelectedRepId('');
                          await loadRepertoires();
                        }}
                        class="style-7 for-icon small rounded clear error-text"
                        aria-label={tr('Delete repertoire', 'Eliminar repertorio')}
                      >
                        <Trash2 class="h-4 w-4" aria-hidden="true" />
                      </button>
                    </Show>
                  </div>

                  <div class="content-box background rounded-xl border border-[var(--border-hairline)] p-3 gap-2">
                    <div class="label-small outline-text">{tr('Current line', 'Línea actual')}</div>
                    <div class="simple-container wrap gap-4">
                      <For each={pathToCurrent()}>
                        {(n, i) => (
                          <button
                            type="button"
                            onClick={() => {
                              setCurrentNodeId(n.id);
                              setNodeComment(n.comment);
                            }}
                            class="style-2 playful"
                            {...(n.id === currentNode()?.id ? { active: '' } : {})}
                            style={{ padding: '4px 9px', 'font-size': '12.5px' }}
                          >
                            {i() === 0
                              ? tr('Start', 'Inicio')
                              : `${n.ply % 2 === 1 ? `${Math.ceil(n.ply / 2)}. ` : ''}${formatSan(n.moveSan ?? '', notation())}`}
                          </button>
                        )}
                      </For>
                    </div>
                  </div>

                  <div class="simple-container direction-column gap-8">
                    <div class="label-medium on-surface-variant-text">
                      {tr('Continuations (move on board to add)', 'Continuaciones (mueve para extender)')}
                    </div>
                    <Show
                      when={childrenOfCurrent().length > 0}
                      fallback={
                        <p class="body-small outline-text" style={{ margin: 0 }}>
                          {tr(
                            'End of branch. Play any legal move on the board to add it.',
                            'Fin de rama. Haz cualquier jugada legal en el tablero para agregarla.'
                          )}
                        </p>
                      }
                    >
                      <div class="simple-container wrap gap-6">
                        <For each={childrenOfCurrent()}>
                          {(c) => (
                            <button
                              type="button"
                              onClick={() => {
                                setCurrentNodeId(c.id);
                                setNodeComment(c.comment);
                              }}
                              class="style-2 rounded anim-ripple"
                            >
                              {formatSan(c.moveSan ?? '', notation())}
                            </button>
                          )}
                        </For>
                      </div>
                    </Show>
                  </div>

                  <Show when={currentNode()?.comment}>
                    <div class="settings-agent-card">
                      <div class="simple-container align-center gap-6 label-medium primary-text">
                        <BookMarked class="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{tr('Key idea', 'Idea estratégica')}</span>
                      </div>
                      <p class="body-small on-surface-text" style={{ margin: 0 }}>
                        {currentNode()?.comment}
                      </p>
                    </div>
                  </Show>

                  <button
                    type="button"
                    onClick={() => void startDrill(rep().id)}
                    class="style-7 rounded primary-container on-primary-container-text variant-bright full-width anim-ripple"
                  >
                    <Play class="h-4 w-4" aria-hidden="true" />
                    <span>{tr('Practice Repertoire (FSRS)', 'Practicar repertorio FSRS')}</span>
                  </button>
                </>
              )}
            </Show>
          </div>
        </div>
      </Show>

      {/* TAB 2: FSRS DRILL */}
      <Show when={tab() === 'drill'}>
        <div class="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
          <div class="flex justify-center lg:col-span-6">
            <ChessboardSolid
              fen={drillFen()}
              orientation={activeRep()?.color ?? (drillFen().split(' ')[1] === 'b' ? 'black' : 'white')}
              movableColor={drillFen().split(' ')[1] === 'b' ? 'black' : 'white'}
              arrows={drillHint()}
              onMove={handleDrillMove}
              maxWidth={530}
            />
          </div>
          <div class="content-box surface-container-low rounded-[14px] border border-[var(--border-hairline)] p-4 gap-3.5 lg:col-span-6">
            <Show
              when={activeDrillCard()}
              fallback={
                <p class="body-small on-surface-variant-text" style={{ margin: 0 }}>
                  {tr(
                    'Pick a repertoire in My Repertoires to start spaced-repetition practice.',
                    'Selecciona un repertorio en Mis repertorios para iniciar tu sesión FSRS.'
                  )}
                </p>
              }
            >
              {(card) => (
                <>
                  <div class="simple-container justify-between body-small outline-text tabular-nums">
                    <span>
                      {tr('Card', 'Tarjeta')} {drillIdx() + 1} / {drillCards().length}
                    </span>
                    <span>
                      {tr('Reps:', 'Repasos:')} {card().reps}
                    </span>
                  </div>
                  <h3 class="title-small on-surface-text" style={{ margin: 0 }}>
                    {card().title}
                  </h3>
                  <p class="body-small on-surface-variant-text" style={{ margin: 0 }}>
                    {tr(
                      'Play your prepared repertoire move on the board.',
                      'Juega tu línea preparada en el tablero.'
                    )}
                  </p>

                  <div aria-live="polite">
                    <Show when={drillStatus() === 'wrong'}>
                      <div class="du-banner anim-error-shake" data-tone="error">
                        <XCircle class="h-4 w-4 shrink-0" aria-hidden="true" />
                        <span class="body-small">
                          {tr('Prepared move:', 'Jugada preparada:')}{' '}
                          <strong>
                            {formatSan(uciToSan(drillFen(), card().solutionUci[0] ?? '') ?? '', notation())}
                          </strong>
                        </span>
                      </div>
                    </Show>

                    <Show when={drillStatus() === 'solved'}>
                      <div class="space-y-3">
                        <div class="du-banner">
                          <CheckCircle2
                            class="h-4 w-4 shrink-0"
                            style={{ color: 'var(--md-sys-color-success)' }}
                            aria-hidden="true"
                          />
                          <div>
                            <div class="label-large" style={{ color: 'var(--md-sys-color-success)' }}>
                              {tr('Exact', 'Exacto')}
                            </div>
                            <Show when={card().promptNote}>
                              <p class="body-small on-surface-variant-text mt-0.5" style={{ margin: 0 }}>
                                {card().promptNote}
                              </p>
                            </Show>
                          </div>
                        </div>

                        <div class="grid grid-cols-2 gap-2 sm:grid-cols-4">
                          <button
                            type="button"
                            onClick={() => void submitDrillGrade(1)}
                            class="style-7 slim rounded error-container on-error-container-text"
                          >
                            {tr('Again', 'Otra vez')}
                          </button>
                          <button
                            type="button"
                            onClick={() => void submitDrillGrade(2)}
                            class="style-7 slim rounded secondary-container on-secondary-container-text"
                          >
                            {tr('Hard', 'Difícil')}
                          </button>
                          <button
                            type="button"
                            onClick={() => void submitDrillGrade(3)}
                            class="style-7 slim rounded primary-container on-primary-container-text"
                          >
                            {tr('Good', 'Bien')}
                          </button>
                          <button
                            type="button"
                            onClick={() => void submitDrillGrade(4)}
                            class="style-7 slim rounded tertiary-container on-tertiary-container-text"
                          >
                            {tr('Easy', 'Fácil')}
                          </button>
                        </div>
                      </div>
                    </Show>
                  </div>
                </>
              )}
            </Show>
          </div>
        </div>
      </Show>

      {/* TAB 3: ECO & EXPLORER */}
      <Show when={tab() === 'explorer'}>
        <div class="grid grid-cols-1 items-start gap-5 xl:grid-cols-12">
          <div class="space-y-3 xl:col-span-5">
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
                maxWidth={480}
              />
            </div>
            <div class="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setExpFen(START_FEN)}
                class="style-7 slim rounded surface-container anim-ripple"
              >
                {tr('Starting position', 'Posición inicial')}
              </button>
              <DuPrettyChoice
                ariaLabel={tr('Explorer source', 'Fuente del explorador')}
                value={expSource()}
                onChange={setExpSource}
                options={[
                  { id: 'lichess', label: 'Lichess' },
                  { id: 'masters', label: tr('Masters', 'Maestros') },
                ]}
              />
            </div>
          </div>

          <div class="space-y-3.5 xl:col-span-7">
            <div class="content-box surface-container-low rounded-[14px] border border-[var(--border-hairline)] p-4 gap-3">
              <div class="simple-container justify-between align-center wrap gap-8">
                <h3 class="label-large on-surface-text flex items-center gap-2" style={{ margin: 0 }}>
                  <Compass class="h-4 w-4 primary-text" aria-hidden="true" />
                  <span>{tr('Opening statistics', 'Estadísticas de apertura')}</span>
                </h3>
                <Show when={expData()?.opening}>
                  {(op) => (
                    <span class="status-chip" data-tone="primary">
                      {op().eco} · {op().name}
                    </span>
                  )}
                </Show>
              </div>

              <Show
                when={(expData()?.moves?.length ?? 0) > 0}
                fallback={
                  <p class="body-small outline-text" style={{ margin: 0 }}>
                    {tr(
                      'No explorer games for this position. Offline ECO search remains available below.',
                      'Sin estadísticas para esta posición; el buscador ECO offline sigue disponible abajo.'
                    )}
                  </p>
                }
              >
                <div class="simple-container direction-column gap-4">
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
                          class="style-7 slim clear full-width justify-start anim-ripple"
                          style={{ padding: '5px 8px' }}
                        >
                          <span class="w-12 text-left label-large on-surface-text">
                            {formatSan(m.san, notation())}
                          </span>
                          <span class="w-20 text-right body-small outline-text tabular-nums">
                            {tot.toLocaleString(localeTag())}
                          </span>
                          <div class="flex-1">
                            <WdlBar white={m.white} draws={m.draws} black={m.black} />
                          </div>
                          <span class="w-12 text-right body-small outline-text tabular-nums">
                            {m.averageRating ?? '—'}
                          </span>
                        </button>
                      );
                    }}
                  </For>
                </div>

                <Show when={(expData()?.topGames?.length ?? 0) > 0}>
                  <DuPrettyDetails
                    summary={`${tr('Notable games', 'Partidas notables')} (${expData()?.topGames.length})`}
                  >
                    <div class="space-y-1.5 pt-1">
                      <For each={(expData()?.topGames ?? []).slice(0, 5)}>
                        {(g) => (
                          <div class="flex items-center justify-between gap-2 rounded-lg background border border-[var(--border-hairline)] px-3 py-1.5">
                            <span class="truncate body-small on-surface-text min-w-0">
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
                              class="style-7 slim rounded surface-container shrink-0"
                              style={{ padding: '4px 9px', 'font-size': '11.5px' }}
                            >
                              {tr('Analyze', 'Analizar')}
                            </button>
                          </div>
                        )}
                      </For>
                    </div>
                  </DuPrettyDetails>
                </Show>
              </Show>
            </div>

            <div class="content-box surface-container-low rounded-[14px] border border-[var(--border-hairline)] p-4 gap-3">
              <div class="d2-select-search">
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
                  class="d2-select-search-input"
                />
                <span class="d2-select-search-ico" aria-hidden="true">
                  <Search class="h-4 w-4" />
                </span>
              </div>
              <div class="max-h-56 overflow-y-auto space-y-1">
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
                      class="flex w-full min-w-0 items-center gap-2.5 rounded-[10px] bg-transparent px-3 py-2 text-left transition-colors hover:bg-[var(--bg-hover)] cursor-pointer"
                      style={{ border: 'none' }}
                    >
                      <span class="status-chip shrink-0" data-tone="primary">
                        {op.eco}
                      </span>
                      <span class="min-w-0 flex-1 truncate text-[13px] font-medium on-surface-text">
                        {lang() === 'es' ? op.nameEs || op.name : op.name}
                      </span>
                      <span class="max-w-[160px] shrink-0 truncate text-[12px] outline-text">{op.pgn}</span>
                    </button>
                  )}
                </For>
              </div>
            </div>
          </div>
        </div>
      </Show>
    </div>
  );
}
