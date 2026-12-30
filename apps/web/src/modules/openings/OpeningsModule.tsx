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
import { BookMarked, CheckCircle2, Copy, Play, Plus, Trash2, XCircle } from 'lucide-solid';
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
import {
  DuAsyncButton,
  DuBadge,
  DuHoldButton,
  DuIconSwapButton,
  DuPrettyChoice,
  DuPrettyDetails,
  DuRollingNumber,
  DuSkeletonReveal,
  DuSlotText,
  triggerErrorShake,
  triggerSpringPop,
} from '../../components/devand/DevandPrimitives';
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
const SIDE_DOT_BORDER = '1.5px solid color-mix(in oklab, var(--md-sys-color-on-surface) 38%, transparent)';

export function OpeningsModule() {
  const notation = () => profile()?.notation ?? 'en';
  const soundOn = () => boardPrefs().soundEnabled;

  let disposed = false;
  let repsAbort: AbortController | null = null;
  let treeAbort: AbortController | null = null;
  let newRepInputEl: HTMLInputElement | undefined;
  let drillBoardWrapEl: HTMLDivElement | undefined;
  let drillFeedbackEl: HTMLDivElement | undefined;

  const [tab, setTab] = createSignal<OpeningsTab>('repertoires');
  const [loadingReps, setLoadingReps] = createSignal(true);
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

  const loadRepertoires = async (currentLang = lang()) => {
    repsAbort?.abort();
    const ac = new AbortController();
    repsAbort = ac;
    try {
      const res = await apiRequest<{ repertoires: RepertoireRecord[] }>(
        `/api/repertoires?lang=${currentLang}`,
        { signal: ac.signal }
      );
      if (disposed || ac.signal.aborted) return;
      setRepertoires(res.repertoires);
      if (!selectedRepId() && res.repertoires[0]) {
        setSelectedRepId(res.repertoires[0].id);
      }
    } catch (err) {
      if (!isAbortError(err)) {
        // ignore transient error
      }
    } finally {
      if (!disposed && !ac.signal.aborted) setLoadingReps(false);
    }
  };

  const loadRepertoireTree = async (id: string, currentLang = lang(), preserveNodeId = false) => {
    if (!id) return;
    treeAbort?.abort();
    const ac = new AbortController();
    treeAbort = ac;
    try {
      const res = await apiRequest<{ repertoire: RepertoireRecord; nodes: RepertoireNode[] }>(
        `/api/repertoires/${id}?lang=${currentLang}`,
        { signal: ac.signal }
      );
      if (disposed || ac.signal.aborted) return;
      setActiveRep(res.repertoire);
      setNodes(res.nodes);
      const kept = preserveNodeId ? res.nodes.find((n) => n.id === currentNodeId()) : undefined;
      const target = kept ?? res.nodes.find((n) => n.parentId === null) ?? res.nodes[0];
      if (target) {
        setCurrentNodeId(target.id);
        setNodeComment(target.comment);
      }
    } catch (err) {
      if (!isAbortError(err)) {
        // ignore transient error
      }
    }
  };

  onMount(() => {
    onCleanup(() => {
      disposed = true;
      repsAbort?.abort();
      treeAbort?.abort();
    });
  });

  createEffect(() => {
    const currentLang = lang();
    void loadRepertoires(currentLang);
  });

  createEffect(() => {
    const id = selectedRepId();
    const currentLang = lang();
    if (id) void loadRepertoireTree(id, currentLang, activeRep()?.id === id);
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
    const currentLang = lang();
    const res = await api.get<{ cards: FsrsCardRecord[] }>(
      `/api/repertoires/${repId}/drill?lang=${currentLang}${all ? '&all=1' : ''}`
    );
    if (disposed) return;
    let cards = res.cards;
    if (cards.length === 0 && !all) {
      const fallback = await api.get<{ cards: FsrsCardRecord[] }>(
        `/api/repertoires/${repId}/drill?lang=${currentLang}&all=1`
      );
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
      queueMicrotask(() => triggerSpringPop(drillFeedbackEl));
    } else {
      setDrillStatus('wrong');
      playChessSound('wrong', soundOn());
      setDrillHint([{ from: expected.slice(0, 2), to: expected.slice(2, 4), brush: 'yellow' }]);
      triggerErrorShake(drillBoardWrapEl);
      queueMicrotask(() => triggerErrorShake(drillFeedbackEl));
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

  const createRepertoire = async (): Promise<boolean> => {
    if (!newRepName().trim()) {
      triggerErrorShake(newRepInputEl);
      newRepInputEl?.focus();
      return false;
    }
    const res = await api.post<{ id: string }>('/api/repertoires', {
      name: newRepName().trim(),
      color: newRepColor(),
      description: tr('Personal repertoire', 'Repertorio personalizado'),
    });
    setNewRepName('');
    await loadRepertoires();
    setSelectedRepId(res.id);
    showToast(tr('Repertoire created.', 'Repertorio creado.'), 'ok');
    return true;
  };

  const activeDrillCard = () => drillCards()[drillIdx()];

  const drillStatusText = createMemo(() => {
    if (drillStatus() === 'solved') return tr('Exact match!', '¡Jugada exacta!');
    if (drillStatus() === 'wrong') return tr('Review prepared move', 'Revisa la jugada preparada');
    return tr('Play your prepared move', 'Juega tu línea preparada');
  });

  const sideChoiceOptions = createMemo(() => [
    {
      id: 'white' as const,
      label: tr('White', 'Blancas'),
      icon: () => (
        <span
          class="inline-block h-2 w-2 rounded-full shrink-0"
          style={{ background: '#f4f2ec', border: SIDE_DOT_BORDER }}
          aria-hidden="true"
        />
      ),
    },
    {
      id: 'black' as const,
      label: tr('Black', 'Negras'),
      icon: () => (
        <span
          class="inline-block h-2 w-2 rounded-full shrink-0"
          style={{ background: '#1e2127', border: SIDE_DOT_BORDER }}
          aria-hidden="true"
        />
      ),
    },
  ]);

  const showKeyIdea = createMemo(() => {
    const comment = currentNode()?.comment?.trim() ?? '';
    const desc = activeRep()?.description?.trim() ?? '';
    return Boolean(comment) && comment !== desc;
  });

  return (
    <div class="space-y-3">
      {/* Sleek borderless underline sub-tabs */}
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div role="tablist" aria-label={tr('Openings sections', 'Secciones de aperturas')} class="dc-subtabs">
          <For each={OPENINGS_MODES}>
            {(mode) => {
              const active = () => tab() === mode.id;
              return (
                <button
                  type="button"
                  role="tab"
                  class="dc-subtab"
                  aria-selected={active() ? 'true' : 'false'}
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
        </div>
      </div>

      {/* TAB 1: REPERTOIRES */}
      <Show when={tab() === 'repertoires'}>
        <div class="grid grid-cols-1 items-start gap-4 xl:grid-cols-12">
          <div class="space-y-3 xl:col-span-3">
            <section
              class="content-box surface-container-low overflow-hidden"
              style={{ padding: '10px', gap: '6px' }}
            >
              <div class="flex items-center justify-between px-1.5 py-0.5">
                <span class="text-[12px] font-semibold text-[var(--text-secondary)]">
                  {tr('Repertoires', 'Repertorios')}
                </span>
                <Show when={repertoires().length > 0}>
                  <DuBadge tone="neutral" size="xs" mono>
                    <DuRollingNumber value={repertoires().length} />
                  </DuBadge>
                </Show>
              </div>
              <DuSkeletonReveal loading={loadingReps()} variant="list" rows={4}>
                <div class="space-y-1 min-w-0">
                  <For each={repertoires()}>
                    {(r) => {
                      const active = () => r.id === selectedRepId();
                      return (
                        <div
                          data-active={active() ? 'true' : 'false'}
                          class="dc-row-card min-w-0 overflow-hidden space-y-1"
                          style={{ padding: '8px 10px' }}
                        >
                          <button
                            type="button"
                            onClick={() => setSelectedRepId(r.id)}
                            class="flex w-full min-w-0 items-center justify-between gap-2 text-left bg-transparent border-0 p-0 cursor-pointer"
                          >
                            <span class="flex min-w-0 flex-1 items-center gap-2 overflow-hidden">
                              <span
                                class="inline-block h-2.5 w-2.5 shrink-0 rounded-full"
                                style={{
                                  background: r.color === 'white' ? '#f4f2ec' : '#1e2127',
                                  border: SIDE_DOT_BORDER,
                                }}
                                aria-hidden="true"
                              />
                              <span class="block min-w-0 flex-1 truncate text-[12.5px] font-semibold text-[var(--text-primary)]">
                                {r.name}
                              </span>
                            </span>
                            <DuBadge tone={(r.dueCount ?? 0) > 0 ? 'primary' : 'neutral'} size="xs" mono>
                              {r.dueCount ?? 0}
                            </DuBadge>
                          </button>
                          <div class="flex min-w-0 items-center justify-between gap-2 text-[11.5px] text-[var(--text-muted)]">
                            <span class="truncate tabular-nums">
                              {r.nodeCount ?? 0} {tr('positions', 'posiciones')}
                            </span>
                            <button
                              type="button"
                              onClick={() => void startDrill(r.id)}
                              class="dc-tool-btn dc-tool-btn--compact shrink-0"
                              style={{ 'block-size': '22px', padding: '0 6px', color: 'var(--accent)' }}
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
              </DuSkeletonReveal>
            </section>

            <section class="content-box surface-container-low" style={{ padding: '12px', gap: '10px' }}>
              <div class="text-[12.5px] font-semibold text-[var(--text-primary)]">
                {tr('New repertoire', 'Nuevo repertorio')}
              </div>
              <input
                ref={newRepInputEl}
                type="text"
                autocomplete="off"
                aria-label={tr('New repertoire name', 'Nombre del nuevo repertorio')}
                value={newRepName()}
                onInput={(e) => setNewRepName(e.currentTarget.value)}
                onKeyDown={(e) => e.key === 'Enter' && void createRepertoire()}
                placeholder={tr('e.g. Sicilian Dragon…', 'Ej. Siciliana Dragón…')}
                class="style-2 full-width"
              />
              <div class="flex flex-wrap items-center gap-2">
                <DuPrettyChoice
                  compact
                  ariaLabel={tr('Repertoire side', 'Color del repertorio')}
                  value={newRepColor()}
                  onChange={setNewRepColor}
                  options={sideChoiceOptions()}
                />
                <DuAsyncButton
                  compact
                  label={tr('Create', 'Crear')}
                  loadingLabel={tr('Creating…', 'Creando…')}
                  successLabel={tr('Created', 'Creado')}
                  icon={() => <Plus class="h-3.5 w-3.5" aria-hidden="true" />}
                  onAction={createRepertoire}
                  class="style-7 slim rounded primary-container on-primary-container-text flex-1 justify-center anim-ripple"
                />
              </div>
            </section>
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

          <section
            class="content-box surface-container-low xl:col-span-4"
            style={{ padding: '16px', gap: '14px' }}
          >
            <DuSkeletonReveal loading={loadingReps() && !activeRep()} variant="lines" rows={4}>
              <Show when={activeRep()}>
                {(rep) => (
                  <div class="space-y-3.5">
                    <div class="flex items-start justify-between gap-2">
                      <div class="min-w-0">
                        <h3 class="text-[14px] font-semibold text-[var(--text-primary)] truncate m-0">
                          {rep().name}
                        </h3>
                        <Show when={rep().description}>
                          <p class="text-[12px] text-[var(--text-secondary)] mt-1 m-0 leading-relaxed">
                            {rep().description}
                          </p>
                        </Show>
                      </div>
                      <div class="flex items-center gap-1 shrink-0">
                        <DuIconSwapButton
                          icon={() => <Copy class="h-3.5 w-3.5" aria-hidden="true" />}
                          iconOnly
                          title={tr('Copy position FEN', 'Copiar FEN actual')}
                          ariaLabel={tr('Copy repertoire FEN', 'Copiar FEN del repertorio')}
                          class="dc-tool-btn dc-tool-btn--icon dc-tool-btn--tonal"
                          onClick={async () => {
                            try {
                              await navigator.clipboard?.writeText(currentNode()?.fen ?? START_FEN);
                              showToast(tr('FEN copied.', 'FEN copiada.'), 'ok');
                            } catch {
                              showToast(
                                tr('Could not access clipboard.', 'No se pudo acceder al portapapeles.'),
                                'info'
                              );
                            }
                          }}
                        />
                        <Show
                          when={
                            !rep().id.startsWith('rep-italiana') &&
                            !rep().id.startsWith('rep-londres') &&
                            !rep().id.startsWith('rep-carokann') &&
                            !rep().id.startsWith('rep-gdd')
                          }
                        >
                          <DuHoldButton
                            compact
                            label={tr('Delete', 'Eliminar')}
                            confirmedLabel={tr('Deleted', 'Eliminado')}
                            icon={() => <Trash2 class="h-3.5 w-3.5" aria-hidden="true" />}
                            title={tr('Hold to delete repertoire', 'Mantén para eliminar repertorio')}
                            onConfirm={() => {
                              void api.delete(`/api/repertoires/${rep().id}`).then(async () => {
                                setSelectedRepId('');
                                await loadRepertoires();
                                showToast(tr('Repertoire deleted.', 'Repertorio eliminado.'), 'info');
                              });
                            }}
                          />
                        </Show>
                      </div>
                    </div>

                    <div
                      class="space-y-1.5 pt-2.5"
                      style={{ 'border-block-start': '1px solid var(--border-subtle)' }}
                    >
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
                                aria-pressed={isCurrent() ? 'true' : 'false'}
                                onClick={() => {
                                  setCurrentNodeId(n.id);
                                  setNodeComment(n.comment);
                                }}
                                class="dc-filter-pill tabular-nums"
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

                    <div
                      class="space-y-2 pt-2.5"
                      style={{ 'border-block-start': '1px solid var(--border-subtle)' }}
                    >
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
                                class="dc-tool-btn dc-tool-btn--tonal"
                                style={{ 'font-family': 'var(--app-mono-font)' }}
                              >
                                {formatSan(c.moveSan ?? '', notation())}
                              </button>
                            )}
                          </For>
                        </div>
                      </Show>
                    </div>

                    <Show when={showKeyIdea()}>
                      <DuPrettyDetails
                        open
                        icon={() => <BookMarked class="h-3.5 w-3.5 text-[var(--accent)]" />}
                        summary={tr('Key idea', 'Idea estratégica')}
                      >
                        <p class="text-[12.5px] text-[var(--text-primary)] m-0 pt-1 leading-relaxed">
                          {currentNode()?.comment}
                        </p>
                      </DuPrettyDetails>
                    </Show>

                    <DuAsyncButton
                      label={tr('Practice Repertoire (FSRS)', 'Practicar repertorio FSRS')}
                      loadingLabel={tr('Loading drill…', 'Cargando práctica…')}
                      successLabel={tr('Ready', 'Listo')}
                      icon={() => <Play class="h-3.5 w-3.5" aria-hidden="true" />}
                      onAction={() => startDrill(rep().id)}
                      class="style-7 slim rounded primary-container on-primary-container-text full-width justify-center anim-ripple"
                    />
                  </div>
                )}
              </Show>
            </DuSkeletonReveal>
          </section>
        </div>
      </Show>

      {/* TAB 2: FSRS DRILL */}
      <Show when={tab() === 'drill'}>
        <div class="grid grid-cols-1 items-start gap-4 lg:grid-cols-12">
          <div class="flex justify-center lg:col-span-6">
            <div ref={drillBoardWrapEl} class="w-full" style={{ 'max-width': '540px' }}>
              <ChessboardSolid
                fen={drillFen()}
                orientation={activeRep()?.color ?? (drillFen().split(' ')[1] === 'b' ? 'black' : 'white')}
                movableColor={drillFen().split(' ')[1] === 'b' ? 'black' : 'white'}
                arrows={drillHint()}
                onMove={handleDrillMove}
                maxWidth={540}
              />
            </div>
          </div>
          <section
            class="content-box surface-container-low lg:col-span-6"
            style={{ padding: '16px', gap: '14px' }}
          >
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
                      {tr('Card', 'Tarjeta')} <DuRollingNumber value={drillIdx() + 1} /> /{' '}
                      {drillCards().length}
                    </span>
                    <DuBadge tone="neutral" size="xs" mono>
                      {tr('Reps:', 'Repasos:')} <DuRollingNumber value={card().reps} />
                    </DuBadge>
                  </div>
                  <h3 class="text-[14px] font-semibold text-[var(--text-primary)] m-0">{card().title}</h3>
                  <p class="text-[12.5px] text-[var(--text-secondary)] m-0">
                    <DuSlotText text={drillStatusText()} />
                  </p>

                  <div aria-live="polite">
                    <Show when={drillStatus() === 'wrong'}>
                      <div
                        ref={drillFeedbackEl}
                        class="flex items-center gap-2 rounded-[10px] px-3 py-2.5 text-[12.5px]"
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
                      <div ref={drillFeedbackEl} class="space-y-3">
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
                            class="dc-tool-btn justify-center"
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
                            class="dc-tool-btn dc-tool-btn--tonal justify-center"
                          >
                            {tr('Hard', 'Difícil')}
                          </button>
                          <button
                            type="button"
                            onClick={() => void submitDrillGrade(3)}
                            class="style-7 slim rounded primary-container on-primary-container-text justify-center anim-ripple"
                          >
                            {tr('Good', 'Bien')}
                          </button>
                          <button
                            type="button"
                            onClick={() => void submitDrillGrade(4)}
                            class="dc-tool-btn justify-center"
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
          </section>
        </div>
      </Show>

      {/* TAB 3: LAZY ECO & EXPLORER */}
      <Show when={tab() === 'explorer'}>
        <Suspense
          fallback={
            <div class="grid grid-cols-1 gap-4 xl:grid-cols-12">
              <div class="w-full max-w-[500px] justify-self-center xl:col-span-5">
                <DuSkeletonReveal
                  variant="board"
                  ariaLabel={tr('Loading opening explorer…', 'Cargando explorador de aperturas…')}
                />
              </div>
              <div class="space-y-3 xl:col-span-7">
                <DuSkeletonReveal variant="card" rows={5} />
                <DuSkeletonReveal variant="card" rows={4} />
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
