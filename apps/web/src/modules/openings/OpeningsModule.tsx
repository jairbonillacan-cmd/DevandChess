import {
  describeIntervalEs,
  type FsrsCardRecord,
  type FsrsGrade,
  formatSan,
  type RepertoireNode,
  type RepertoireRecord,
  uciToSan,
} from '@escaque/shared';
import { Chess } from 'chess.js';
import { BookMarked, CheckCircle2, Play, Plus, Trash2, XCircle } from 'lucide-solid';
import {
  createEffect,
  createMemo,
  createSignal,
  For,
  lazy,
  onCleanup,
  onMount,
  Show,
  Suspense,
} from 'solid-js';
import { type BoardArrow, ChessboardSolid } from '../../components/board/ChessboardSolid';
import { api, apiRequest, isAbortError } from '../../lib/api';
import { lang, tr } from '../../lib/i18n';
import { playChessSound } from '../../lib/sound';
import { boardPrefs, profile, showToast } from '../../store/appStore';

const EcoExplorerView = lazy(() => import('./EcoExplorerView').then((m) => ({ default: m.EcoExplorerView })));

type OpeningsTab = 'repertoires' | 'drill' | 'explorer';

const OPENINGS_MODES: ReadonlyArray<{ id: OpeningsTab; labelEn: string; labelEs: string }> = [
  { id: 'repertoires', labelEn: 'My Repertoires', labelEs: 'Mis repertorios' },
  { id: 'drill', labelEn: 'FSRS Drill', labelEs: 'Practicar FSRS' },
  { id: 'explorer', labelEn: 'ECO & Explorer', labelEs: 'Explorador ECO' },
];

const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

export function OpeningsModule() {
  const notation = () => profile()?.notation ?? 'en';
  const soundOn = () => boardPrefs().soundEnabled;

  let disposed = false;
  let repsAbort: AbortController | null = null;
  let treeAbort: AbortController | null = null;

  const [tab, setTab] = createSignal<OpeningsTab>('repertoires');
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

  const loadRepertoires = async () => {
    repsAbort?.abort();
    const ac = new AbortController();
    repsAbort = ac;
    try {
      const res = await apiRequest<{ repertoires: RepertoireRecord[] }>('/api/repertoires', {
        signal: ac.signal,
      });
      if (disposed || ac.signal.aborted) return;
      setRepertoires(res.repertoires);
      if (!selectedRepId() && res.repertoires[0]) {
        setSelectedRepId(res.repertoires[0].id);
      }
    } catch (err) {
      if (!isAbortError(err)) {
        // ignore transient error
      }
    }
  };

  const loadRepertoireTree = async (id: string) => {
    if (!id) return;
    treeAbort?.abort();
    const ac = new AbortController();
    treeAbort = ac;
    try {
      const res = await apiRequest<{ repertoire: RepertoireRecord; nodes: RepertoireNode[] }>(
        `/api/repertoires/${id}`,
        { signal: ac.signal }
      );
      if (disposed || ac.signal.aborted) return;
      setActiveRep(res.repertoire);
      setNodes(res.nodes);
      const root = res.nodes.find((n) => n.parentId === null) ?? res.nodes[0];
      if (root) {
        setCurrentNodeId(root.id);
        setNodeComment(root.comment);
      }
    } catch (err) {
      if (!isAbortError(err)) {
        // ignore transient error
      }
    }
  };

  onMount(() => {
    void loadRepertoires();
    onCleanup(() => {
      disposed = true;
      repsAbort?.abort();
      treeAbort?.abort();
    });
  });

  createEffect(() => {
    const id = selectedRepId();
    if (id) void loadRepertoireTree(id);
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
    <div class="space-y-3">
      {/* Whisper-quiet 28px inline mode pills — ZERO double-nested DuPrettyTabs! */}
      <div class="flex flex-wrap items-center justify-between gap-2">
        <fieldset
          aria-label={tr('Openings sections', 'Secciones de aperturas')}
          class="dc-toggle-group h-7 border-0 m-0 min-w-0 max-w-full overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          <For each={OPENINGS_MODES}>
            {(mode) => {
              const active = () => tab() === mode.id;
              return (
                <button
                  type="button"
                  class="dc-toggle-pill shrink-0 whitespace-nowrap"
                  data-active={active() ? 'true' : 'false'}
                  aria-pressed={active() ? 'true' : 'false'}
                  onPointerOver={() => {
                    if (mode.id === 'explorer') void EcoExplorerView.preload();
                  }}
                  onFocus={() => {
                    if (mode.id === 'explorer') void EcoExplorerView.preload();
                  }}
                  onClick={() =>
                    mode.id === 'drill' && drillCards().length === 0 && selectedRepId()
                      ? void startDrill(selectedRepId())
                      : setTab(mode.id)
                  }
                >
                  {lang() === 'es' ? mode.labelEs : mode.labelEn}
                </button>
              );
            }}
          </For>
        </fieldset>
      </div>

      {/* TAB 1: REPERTOIRES */}
      <Show when={tab() === 'repertoires'}>
        <div class="grid grid-cols-1 items-start gap-4 xl:grid-cols-12">
          <div class="space-y-3 xl:col-span-3">
            <div class="rounded-[14px] bg-[var(--bg-surface)] ring-1 ring-inset ring-[var(--border-subtle)] p-2.5 space-y-1.5 overflow-hidden">
              <div class="text-[12px] font-semibold text-[var(--text-secondary)] px-1.5 py-0.5">
                {tr('Repertoires', 'Repertorios')}
              </div>
              <div class="space-y-0.5 min-w-0">
                <For each={repertoires()}>
                  {(r) => {
                    const active = () => r.id === selectedRepId();
                    return (
                      <div
                        class={`min-w-0 overflow-hidden rounded-[9px] px-2.5 py-2 space-y-1 transition-[background-color,box-shadow] duration-150 ${
                          active()
                            ? 'bg-[var(--dc-active-soft)] ring-1 ring-inset ring-[var(--dc-active-border)]'
                            : 'bg-transparent hover:bg-[var(--bg-hover)]'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => setSelectedRepId(r.id)}
                          class="flex w-full min-w-0 items-center justify-between gap-2 text-left bg-transparent border-0 p-0 cursor-pointer"
                        >
                          <span class="flex min-w-0 flex-1 items-center gap-2 overflow-hidden">
                            <span
                              class="inline-block h-2.5 w-2.5 shrink-0 rounded-full ring-1 ring-[var(--border-strong)]"
                              style={{ background: r.color === 'white' ? '#f4f2ec' : '#1f2329' }}
                              aria-hidden="true"
                            />
                            <span class="block min-w-0 flex-1 truncate text-[12.5px] font-semibold text-[var(--text-primary)]">
                              {r.name}
                            </span>
                          </span>
                          <span class="rounded-[6px] bg-[var(--bg-elevated)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--text-secondary)] shrink-0 tabular-nums">
                            {r.dueCount ?? 0}
                          </span>
                        </button>
                        <div class="flex min-w-0 items-center justify-between gap-2 text-[11.5px] text-[var(--text-muted)]">
                          <span class="truncate tabular-nums">
                            {r.nodeCount ?? 0} {tr('positions', 'posiciones')}
                          </span>
                          <button
                            type="button"
                            onClick={() => void startDrill(r.id)}
                            class="inline-flex h-6 items-center gap-1 rounded-[6px] bg-transparent px-1.5 text-[11.5px] font-medium text-[var(--accent)] hover:bg-[var(--bg-elevated)] shrink-0 transition-colors cursor-pointer"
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

            <div class="rounded-[14px] bg-[var(--bg-surface)] ring-1 ring-inset ring-[var(--border-subtle)] p-3 space-y-2.5">
              <div class="text-[12.5px] font-semibold text-[var(--text-primary)]">
                {tr('New repertoire', 'Nuevo repertorio')}
              </div>
              <input
                type="text"
                autocomplete="off"
                aria-label={tr('New repertoire name', 'Nombre del nuevo repertorio')}
                value={newRepName()}
                onInput={(e) => setNewRepName(e.currentTarget.value)}
                onKeyDown={(e) => e.key === 'Enter' && void createRepertoire()}
                placeholder={tr('e.g. Sicilian Dragon…', 'Ej. Siciliana Dragón…')}
                class="w-full h-9 rounded-[9px] bg-[var(--bg-elevated)] px-3 text-[12.5px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] border-0 ring-1 ring-inset ring-transparent focus:ring-[var(--accent)] focus:outline-none"
              />
              <div class="flex items-center gap-2">
                <fieldset
                  aria-label={tr('Repertoire side', 'Color del repertorio')}
                  class="inline-flex items-center gap-0.5 rounded-[8px] bg-[var(--bg-elevated)] p-0.5 h-8 border-0 m-0 min-w-0"
                >
                  <For each={['white', 'black'] as const}>
                    {(side) => {
                      const selected = () => newRepColor() === side;
                      return (
                        <button
                          type="button"
                          aria-pressed={selected() ? 'true' : 'false'}
                          onClick={() => setNewRepColor(side)}
                          class={`inline-flex h-7 items-center gap-1 rounded-[6px] px-2 text-[11.5px] font-medium cursor-pointer transition-[background-color,color,box-shadow,transform] duration-150 active:scale-[0.97] ${
                            selected()
                              ? 'bg-[var(--dc-active-bg)] text-[var(--text-primary)] ring-1 ring-inset ring-[var(--dc-active-border)]'
                              : 'bg-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                          }`}
                        >
                          <span
                            class="inline-block h-2 w-2 rounded-full ring-1 ring-[var(--border-strong)]"
                            style={{ background: side === 'white' ? '#f4f2ec' : '#1f2329' }}
                            aria-hidden="true"
                          />
                          <span>{side === 'white' ? tr('White', 'Blancas') : tr('Black', 'Negras')}</span>
                        </button>
                      );
                    }}
                  </For>
                </fieldset>
                <button
                  type="button"
                  onClick={() => void createRepertoire()}
                  class="inline-flex h-8 flex-1 items-center justify-center gap-1 rounded-[8px] px-2.5 text-[12px] font-semibold cursor-pointer transition-[filter,transform] duration-150 hover:brightness-105 active:scale-[0.97]"
                  style={{
                    background: 'color-mix(in oklab, var(--accent) 90%, var(--bg-surface))',
                    color: 'var(--md-sys-color-on-primary)',
                  }}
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
              maxWidth={540}
            />
          </div>

          <div class="rounded-[14px] bg-[var(--bg-surface)] ring-1 ring-inset ring-[var(--border-subtle)] p-4 space-y-3.5 xl:col-span-4">
            <Show when={activeRep()}>
              {(rep) => (
                <>
                  <div class="flex items-start justify-between gap-2">
                    <div class="min-w-0">
                      <h3 class="text-[14px] font-semibold text-[var(--text-primary)] truncate m-0">
                        {rep().name}
                      </h3>
                      <Show when={rep().description}>
                        <p class="text-[12px] text-[var(--text-secondary)] mt-0.5 m-0">{rep().description}</p>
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
                        class="inline-flex h-8 w-8 items-center justify-center rounded-[8px] bg-transparent text-[var(--text-muted)] hover:bg-[var(--dc-err-hover)] hover:text-[var(--state-danger)] transition-colors cursor-pointer"
                        aria-label={tr('Delete repertoire', 'Eliminar repertorio')}
                      >
                        <Trash2 class="h-4 w-4" aria-hidden="true" />
                      </button>
                    </Show>
                  </div>

                  <div class="space-y-1.5 pt-2.5 border-t border-[var(--border-subtle)]">
                    <div class="text-[11px] font-medium text-[var(--text-muted)]">
                      {tr('Current line', 'Línea actual')}
                    </div>
                    <div class="flex flex-wrap gap-1">
                      <For each={pathToCurrent()}>
                        {(n, i) => {
                          const isCurrent = () => n.id === currentNode()?.id;
                          return (
                            <button
                              type="button"
                              onClick={() => {
                                setCurrentNodeId(n.id);
                                setNodeComment(n.comment);
                              }}
                              class={`h-7 rounded-[7px] px-2 text-[12px] font-medium tabular-nums cursor-pointer transition-[background-color,color,box-shadow,transform] duration-150 active:scale-[0.97] ${
                                isCurrent()
                                  ? 'bg-[var(--dc-active-bg)] text-[var(--text-primary)] ring-1 ring-inset ring-[var(--dc-active-border)]'
                                  : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                              }`}
                              style={{ 'font-family': i() === 0 ? undefined : 'var(--app-mono-font)' }}
                            >
                              {i() === 0
                                ? tr('Start', 'Inicio')
                                : `${n.ply % 2 === 1 ? `${Math.ceil(n.ply / 2)}. ` : ''}${formatSan(n.moveSan ?? '', notation())}`}
                            </button>
                          );
                        }}
                      </For>
                    </div>
                  </div>

                  <div class="space-y-2 pt-2.5 border-t border-[var(--border-subtle)]">
                    <div class="text-[12px] font-medium text-[var(--text-secondary)]">
                      {tr('Continuations (move on board to add)', 'Continuaciones (mueve para extender)')}
                    </div>
                    <Show
                      when={childrenOfCurrent().length > 0}
                      fallback={
                        <p class="text-[12px] text-[var(--text-muted)] m-0">
                          {tr(
                            'End of branch. Play any legal move on the board to add it.',
                            'Fin de rama. Haz cualquier jugada legal en el tablero para agregarla.'
                          )}
                        </p>
                      }
                    >
                      <div class="flex flex-wrap gap-1.5">
                        <For each={childrenOfCurrent()}>
                          {(c) => (
                            <button
                              type="button"
                              onClick={() => {
                                setCurrentNodeId(c.id);
                                setNodeComment(c.comment);
                              }}
                              class="h-8 rounded-[8px] bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] px-3 text-[12.5px] font-medium text-[var(--text-primary)] cursor-pointer transition-[background-color,transform] duration-150 active:scale-[0.97]"
                              style={{ 'font-family': 'var(--app-mono-font)' }}
                            >
                              {formatSan(c.moveSan ?? '', notation())}
                            </button>
                          )}
                        </For>
                      </div>
                    </Show>
                  </div>

                  <Show when={currentNode()?.comment}>
                    <div class="rounded-[10px] bg-[var(--bg-elevated)] p-3 space-y-1">
                      <div class="flex items-center gap-1.5 text-[11.5px] font-semibold text-[var(--accent)]">
                        <BookMarked class="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{tr('Key idea', 'Idea estratégica')}</span>
                      </div>
                      <p class="text-[12.5px] text-[var(--text-primary)] m-0 leading-relaxed">
                        {currentNode()?.comment}
                      </p>
                    </div>
                  </Show>

                  <button
                    type="button"
                    onClick={() => void startDrill(rep().id)}
                    class="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-[9px] px-4 text-[13px] font-semibold cursor-pointer transition-[filter,transform] duration-150 hover:brightness-105 active:scale-[0.98]"
                    style={{
                      background: 'color-mix(in oklab, var(--accent) 90%, var(--bg-surface))',
                      color: 'var(--md-sys-color-on-primary)',
                    }}
                  >
                    <Play class="h-3.5 w-3.5" aria-hidden="true" />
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
        <div class="grid grid-cols-1 items-start gap-4 lg:grid-cols-12">
          <div class="flex justify-center lg:col-span-6">
            <ChessboardSolid
              fen={drillFen()}
              orientation={activeRep()?.color ?? (drillFen().split(' ')[1] === 'b' ? 'black' : 'white')}
              movableColor={drillFen().split(' ')[1] === 'b' ? 'black' : 'white'}
              arrows={drillHint()}
              onMove={handleDrillMove}
              maxWidth={540}
            />
          </div>
          <div class="rounded-[14px] bg-[var(--bg-surface)] ring-1 ring-inset ring-[var(--border-subtle)] p-4 space-y-3.5 lg:col-span-6">
            <Show
              when={activeDrillCard()}
              fallback={
                <p class="text-[12.5px] text-[var(--text-secondary)] m-0">
                  {tr(
                    'Pick a repertoire in My Repertoires to start spaced-repetition practice.',
                    'Selecciona un repertorio en Mis repertorios para iniciar tu sesión FSRS.'
                  )}
                </p>
              }
            >
              {(card) => (
                <>
                  <div class="flex items-center justify-between text-[12px] text-[var(--text-muted)] tabular-nums">
                    <span>
                      {tr('Card', 'Tarjeta')} {drillIdx() + 1} / {drillCards().length}
                    </span>
                    <span>
                      {tr('Reps:', 'Repasos:')} {card().reps}
                    </span>
                  </div>
                  <h3 class="text-[14px] font-semibold text-[var(--text-primary)] m-0">{card().title}</h3>
                  <p class="text-[12.5px] text-[var(--text-secondary)] m-0">
                    {tr(
                      'Play your prepared repertoire move on the board.',
                      'Juega tu línea preparada en el tablero.'
                    )}
                  </p>

                  <div aria-live="polite">
                    <Show when={drillStatus() === 'wrong'}>
                      <div
                        class="flex items-center gap-2 rounded-[10px] px-3 py-2.5 text-[12.5px] anim-error-shake"
                        style={{
                          background: 'color-mix(in oklab, var(--state-danger) 12%, var(--bg-elevated))',
                          color: 'var(--state-danger)',
                        }}
                      >
                        <XCircle class="h-4 w-4 shrink-0" aria-hidden="true" />
                        <span>
                          {tr('Prepared move:', 'Jugada preparada:')}{' '}
                          <strong>
                            {formatSan(uciToSan(drillFen(), card().solutionUci[0] ?? '') ?? '', notation())}
                          </strong>
                        </span>
                      </div>
                    </Show>

                    <Show when={drillStatus() === 'solved'}>
                      <div class="space-y-3">
                        <div
                          class="flex items-start gap-2 rounded-[10px] px-3 py-2.5"
                          style={{
                            background: 'color-mix(in oklab, var(--state-good) 12%, var(--bg-elevated))',
                          }}
                        >
                          <CheckCircle2
                            class="mt-0.5 h-4 w-4 shrink-0"
                            style={{ color: 'var(--state-good)' }}
                            aria-hidden="true"
                          />
                          <div>
                            <div class="text-[12.5px] font-semibold" style={{ color: 'var(--state-good)' }}>
                              {tr('Exact', 'Exacto')}
                            </div>
                            <Show when={card().promptNote}>
                              <p class="text-[12px] text-[var(--text-secondary)] mt-0.5 m-0">
                                {card().promptNote}
                              </p>
                            </Show>
                          </div>
                        </div>

                        <div class="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                          <button
                            type="button"
                            onClick={() => void submitDrillGrade(1)}
                            class="h-8 rounded-[8px] px-2 text-[12px] font-medium cursor-pointer transition-[filter,transform] duration-150 active:scale-[0.97]"
                            style={{
                              background: 'color-mix(in oklab, var(--state-danger) 15%, var(--bg-elevated))',
                              color: 'var(--state-danger)',
                            }}
                          >
                            {tr('Again', 'Otra vez')}
                          </button>
                          <button
                            type="button"
                            onClick={() => void submitDrillGrade(2)}
                            class="h-8 rounded-[8px] bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] px-2 text-[12px] font-medium text-[var(--text-primary)] cursor-pointer transition-[background-color,transform] duration-150 active:scale-[0.97]"
                          >
                            {tr('Hard', 'Difícil')}
                          </button>
                          <button
                            type="button"
                            onClick={() => void submitDrillGrade(3)}
                            class="h-8 rounded-[8px] px-2 text-[12px] font-semibold cursor-pointer transition-[filter,transform] duration-150 active:scale-[0.97]"
                            style={{
                              background: 'color-mix(in oklab, var(--accent) 90%, var(--bg-surface))',
                              color: 'var(--md-sys-color-on-primary)',
                            }}
                          >
                            {tr('Good', 'Bien')}
                          </button>
                          <button
                            type="button"
                            onClick={() => void submitDrillGrade(4)}
                            class="h-8 rounded-[8px] px-2 text-[12px] font-medium cursor-pointer transition-[filter,transform] duration-150 active:scale-[0.97]"
                            style={{
                              background: 'color-mix(in oklab, var(--state-good) 15%, var(--bg-elevated))',
                              color: 'var(--state-good)',
                            }}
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

      {/* TAB 3: LAZY ECO & EXPLORER */}
      <Show when={tab() === 'explorer'}>
        <Suspense
          fallback={
            <div
              role="status"
              aria-busy="true"
              class="grid grid-cols-1 gap-4 xl:grid-cols-12"
              aria-label={tr('Loading opening explorer…', 'Cargando explorador de aperturas…')}
            >
              <div class="rounded-[14px] bg-[var(--bg-surface)] aspect-square w-full max-w-[500px] justify-self-center opacity-70 xl:col-span-5" />
              <div class="space-y-3 xl:col-span-7">
                <div class="rounded-[14px] bg-[var(--bg-surface)] h-56 opacity-70" />
                <div class="rounded-[14px] bg-[var(--bg-surface)] h-48 opacity-55" />
              </div>
            </div>
          }
        >
          <EcoExplorerView />
        </Suspense>
      </Show>
    </div>
  );
}
