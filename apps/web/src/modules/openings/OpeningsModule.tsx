import {
  describeIntervalEs,
  type FsrsCardRecord,
  type FsrsGrade,
  formatSan,
  type RepertoireNode,
  type RepertoireRecord,
  reviewFsrsCard,
  uciToSan,
} from '@escaque/shared';
import { Chess } from 'chess.js';
import {
  BookMarked,
  CheckCircle2,
  Copy,
  Lightbulb,
  Microscope,
  Play,
  Plus,
  RotateCcw,
  Trash2,
  XCircle,
} from 'lucide-solid';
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
  untrack,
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
  DuTag,
  triggerErrorShake,
  triggerSpringPop,
} from '../../components/devand/DevandPrimitives';
import { api, apiRequest, isAbortError } from '../../lib/api';
import { lang, tr } from '../../lib/i18n';
import { playChessSound } from '../../lib/sound';
import { boardPrefs, openInAnalysis, prefetchDestination, profile, showToast } from '../../store/appStore';

const EcoExplorerView = lazy(() => import('./EcoExplorerView').then((m) => ({ default: m.EcoExplorerView })));

type OpeningsTab = 'repertoires' | 'drill' | 'explorer';

interface MasteryStats {
  due: number;
  learned: number;
  total: number;
  pct: number;
}

const OPENINGS_MODES: ReadonlyArray<{ id: OpeningsTab; labelEn: string; labelEs: string }> = [
  { id: 'repertoires', labelEn: 'My Repertoires', labelEs: 'Mis repertorios' },
  { id: 'drill', labelEn: 'FSRS Drill', labelEs: 'Practicar FSRS' },
  { id: 'explorer', labelEn: 'ECO & Explorer', labelEs: 'Explorador ECO' },
];

const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const SIDE_DOT_BORDER = '1.5px solid color-mix(in oklab, var(--md-sys-color-on-surface) 38%, transparent)';

function isSeededRepertoire(id: string): boolean {
  return (
    id.startsWith('rep-italiana') ||
    id.startsWith('rep-londres') ||
    id.startsWith('rep-carokann') ||
    id.startsWith('rep-gdd')
  );
}

function computeMastery(cards: readonly FsrsCardRecord[]): MasteryStats {
  const total = cards.length;
  if (total === 0) return { due: 0, learned: 0, total: 0, pct: 0 };
  const nowIso = new Date().toISOString();
  let due = 0;
  for (const card of cards) {
    if (card.due <= nowIso) due++;
  }
  const learned = Math.max(0, total - due);
  const pct = Math.round((learned / total) * 100);
  return { due, learned, total, pct };
}

function buildPgnFromChain(chain: readonly RepertoireNode[]): string {
  const parts: string[] = [];
  for (const node of chain) {
    if (!node.moveSan) continue;
    if (node.ply % 2 === 1) {
      parts.push(`${Math.ceil(node.ply / 2)}. ${node.moveSan}`);
    } else {
      parts.push(node.moveSan);
    }
  }
  return parts.join(' ');
}

function formatShortInterval(days: number, currentLang: 'en' | 'es'): string {
  if (days <= 0) return currentLang === 'es' ? 'Hoy' : 'Today';
  if (days < 30) return `${days}d`;
  const months = Math.round(days / 30);
  if (months < 12) return currentLang === 'es' ? `${months}m` : `${months}mo`;
  return currentLang === 'es' ? '1a' : '1y';
}

async function copyTextGuarded(text: string): Promise<void> {
  try {
    if (!navigator.clipboard?.writeText) {
      showToast(tr('Could not access clipboard.', 'No se pudo acceder al portapapeles.'), 'info');
      return;
    }
    await navigator.clipboard.writeText(text);
    showToast(tr('FEN copied.', 'FEN copiada.'), 'ok');
  } catch {
    showToast(tr('Could not access clipboard.', 'No se pudo acceder al portapapeles.'), 'info');
  }
}

export function OpeningsModule() {
  const notation = () => profile()?.notation ?? 'en';
  const soundOn = () => boardPrefs().soundEnabled;

  let disposed = false;
  let repsAbort: AbortController | null = null;
  let treeAbort: AbortController | null = null;
  let drillAbort: AbortController | null = null;
  let newRepInputEl: HTMLInputElement | undefined;
  let drillBoardWrapEl: HTMLDivElement | undefined;
  let drillFeedbackEl: HTMLDivElement | undefined;
  let drillStreakEl: HTMLSpanElement | undefined;

  const [tab, setTab] = createSignal<OpeningsTab>('repertoires');
  const [loadingReps, setLoadingReps] = createSignal(true);
  const [repertoires, setRepertoires] = createSignal<RepertoireRecord[]>([]);
  const [selectedRepId, setSelectedRepId] = createSignal('');
  const [activeRep, setActiveRep] = createSignal<RepertoireRecord | null>(null);
  const [nodes, setNodes] = createSignal<RepertoireNode[]>([]);
  const [activeRepCards, setActiveRepCards] = createSignal<FsrsCardRecord[]>([]);
  const [masteryByRep, setMasteryByRep] = createSignal<Record<string, MasteryStats>>({});
  const [currentNodeId, setCurrentNodeId] = createSignal('');

  const [newRepName, setNewRepName] = createSignal('');
  const [newRepColor, setNewRepColor] = createSignal<'white' | 'black'>('white');

  const [drillCards, setDrillCards] = createSignal<FsrsCardRecord[]>([]);
  const [drillIdx, setDrillIdx] = createSignal(0);
  const [drillFen, setDrillFen] = createSignal(START_FEN);
  const [drillLastMove, setDrillLastMove] = createSignal<[string, string] | null>(null, { equals: false });
  const [drillStatus, setDrillStatus] = createSignal<'solving' | 'wrong' | 'solved'>('solving');
  const [drillHint, setDrillHint] = createSignal<BoardArrow[]>([]);
  const [drillStreak, setDrillStreak] = createSignal(0);
  const [drillHadMistake, setDrillHadMistake] = createSignal(false);
  const [drillSubmitting, setDrillSubmitting] = createSignal(false);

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
      const currentSelected = selectedRepId();
      if (!currentSelected || !res.repertoires.some((r) => r.id === currentSelected)) {
        setSelectedRepId(res.repertoires[0]?.id ?? '');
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
    if (!id) {
      setActiveRep(null);
      setNodes([]);
      setActiveRepCards([]);
      return;
    }
    treeAbort?.abort();
    const ac = new AbortController();
    treeAbort = ac;
    try {
      const [treeRes, cardsRes] = await Promise.all([
        apiRequest<{ repertoire: RepertoireRecord; nodes: RepertoireNode[] }>(
          `/api/repertoires/${id}?lang=${currentLang}`,
          { signal: ac.signal }
        ),
        apiRequest<{ cards: FsrsCardRecord[] }>(`/api/repertoires/${id}/drill?lang=${currentLang}&all=1`, {
          signal: ac.signal,
        }),
      ]);
      if (disposed || ac.signal.aborted) return;
      setActiveRep(treeRes.repertoire);
      setNodes(treeRes.nodes);
      setActiveRepCards(cardsRes.cards);
      const stats = computeMastery(cardsRes.cards);
      setMasteryByRep((prev) => ({ ...prev, [id]: stats }));

      const kept = preserveNodeId ? treeRes.nodes.find((n) => n.id === currentNodeId()) : undefined;
      const target = kept ?? treeRes.nodes.find((n) => n.parentId === null) ?? treeRes.nodes[0];
      if (target) {
        setCurrentNodeId(target.id);
      }
    } catch (err) {
      if (!isAbortError(err)) {
        // ignore transient error
      }
    }
  };

  const activeDrillCard = () => drillCards()[drillIdx()];

  const submitDrillGrade = async (grade: FsrsGrade) => {
    const card = activeDrillCard();
    if (!card || drillSubmitting()) return;
    setDrillSubmitting(true);
    try {
      const res = await api.post<{ card: FsrsCardRecord }>(`/api/fsrs/${card.id}/review`, { grade });
      if (disposed) return;

      const updatedCard = res.card;
      const repId = card.refId;
      setActiveRepCards((prev) => {
        const nextList = prev.map((c) => (c.id === updatedCard.id ? updatedCard : c));
        if (repId && nextList.length > 0) {
          setMasteryByRep((m) => ({ ...m, [repId]: computeMastery(nextList) }));
        }
        return nextList;
      });

      const days = updatedCard.scheduledDays;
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
        setDrillLastMove(null);
        setDrillStatus('solving');
        setDrillHint([]);
        setDrillHadMistake(false);
      } else {
        showToast(tr('Repertoire drill complete.', 'Sesión de repertorio completada.'), 'ok');
        await loadRepertoires();
        if (selectedRepId()) {
          await loadRepertoireTree(selectedRepId(), lang(), true);
        }
        setTab('repertoires');
      }
    } catch {
      showToast(
        tr('Could not save review. Please try again.', 'No se pudo guardar el repaso. Intenta de nuevo.'),
        'err'
      );
      triggerErrorShake(drillFeedbackEl);
    } finally {
      if (!disposed) setDrillSubmitting(false);
    }
  };

  onMount(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (tab() !== 'drill' || drillStatus() !== 'solved' || drillSubmitting()) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      ) {
        return;
      }
      if (e.key === '1' || e.key === '2' || e.key === '3' || e.key === '4') {
        e.preventDefault();
        void submitDrillGrade(Number(e.key) as FsrsGrade);
      }
    };
    window.addEventListener('keydown', onKeyDown);

    onCleanup(() => {
      disposed = true;
      window.removeEventListener('keydown', onKeyDown);
      repsAbort?.abort();
      treeAbort?.abort();
      drillAbort?.abort();
    });
  });

  createEffect(() => {
    const currentLang = lang();
    void loadRepertoires(currentLang);
  });

  createEffect(() => {
    const id = selectedRepId();
    const currentLang = lang();
    const preserve = untrack(() => activeRep()?.id === id);
    if (id) void loadRepertoireTree(id, currentLang, preserve);
  });

  const currentNode = createMemo(() => nodes().find((n) => n.id === currentNodeId()) ?? nodes()[0]);
  const childrenOfCurrent = createMemo(() => {
    const cur = currentNode();
    if (!cur) return [];
    return nodes().filter((n) => n.parentId === cur.id);
  });

  const treeLastMove = createMemo<[string, string] | null>(() => {
    const uci = currentNode()?.moveUci;
    if (!uci || uci.length < 4) return null;
    return [uci.slice(0, 2), uci.slice(2, 4)];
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

  const activeMastery = createMemo<MasteryStats>(() => {
    const rep = activeRep();
    if (!rep) return { due: 0, learned: 0, total: 0, pct: 0 };
    const cached = masteryByRep()[rep.id];
    if (cached) return cached;
    return computeMastery(activeRepCards());
  });

  const drillProgressRatio = createMemo(() => {
    const total = drillCards().length;
    if (total === 0) return 0;
    const completed = drillIdx() + (drillStatus() === 'solved' ? 1 : 0);
    return Math.max(0, Math.min(1, completed / total));
  });

  const gradePreviews = createMemo<Record<FsrsGrade, string>>(() => {
    const card = activeDrillCard();
    const currentLang = lang();
    if (!card) return { 1: '', 2: '', 3: '', 4: '' };
    const now = new Date();
    return {
      1: formatShortInterval(reviewFsrsCard(card, 1, now).scheduledDays, currentLang),
      2: formatShortInterval(reviewFsrsCard(card, 2, now).scheduledDays, currentLang),
      3: formatShortInterval(reviewFsrsCard(card, 3, now).scheduledDays, currentLang),
      4: formatShortInterval(reviewFsrsCard(card, 4, now).scheduledDays, currentLang),
    };
  });

  const handleOpenRepertoireInAnalyze = () => {
    const rep = activeRep();
    const cur = currentNode();
    const chain = pathToCurrent();
    const pgn = buildPgnFromChain(chain);
    const title = rep?.name ?? tr('Repertoire Line', 'Línea de repertorio');
    openInAnalysis({
      pgn: pgn || undefined,
      fen: pgn ? undefined : (cur?.fen ?? START_FEN),
      title,
      newTab: true,
    });
  };

  const handleTreeBoardMove = async (from: string, to: string, promotion?: string) => {
    const rep = activeRep();
    const cur = currentNode();
    if (!rep || !cur) return;

    const uci = `${from}${to}${promotion ?? ''}`;
    const existing = childrenOfCurrent().find((c) => c.moveUci === uci);
    if (existing) {
      setCurrentNodeId(existing.id);
      playChessSound('move', soundOn());
      return;
    }

    const chess = new Chess(cur.fen);
    const mv = chess.move({ from, to, promotion: promotion ?? 'q' });
    if (!mv) return;

    try {
      const res = await api.post<{ id: string }>(`/api/repertoires/${rep.id}/nodes`, {
        parentId: cur.id,
        fen: chess.fen(),
        moveUci: uci,
        moveSan: mv.san,
        ply: cur.ply + 1,
        comment: '',
        createFsrsCard: true,
      });
      if (disposed) return;
      playChessSound('move', soundOn());
      await Promise.all([loadRepertoireTree(rep.id), loadRepertoires()]);
      if (disposed) return;
      setCurrentNodeId(res.id);
      showToast(tr('Move added to repertoire and scheduled in FSRS.', 'Jugada añadida al repertorio.'), 'ok');
    } catch {
      showToast(tr('Could not add move to repertoire.', 'No se pudo añadir la jugada al repertorio.'), 'err');
    }
  };

  const startDrill = async (repId: string, all = false) => {
    drillAbort?.abort();
    const ac = new AbortController();
    drillAbort = ac;
    const currentLang = lang();
    try {
      const res = await apiRequest<{ cards: FsrsCardRecord[] }>(
        `/api/repertoires/${repId}/drill?lang=${currentLang}${all ? '&all=1' : ''}`,
        { signal: ac.signal }
      );
      if (disposed || ac.signal.aborted) return;
      let cards = res.cards;
      if (cards.length === 0 && !all) {
        const fallback = await apiRequest<{ cards: FsrsCardRecord[] }>(
          `/api/repertoires/${repId}/drill?lang=${currentLang}&all=1`,
          { signal: ac.signal }
        );
        if (disposed || ac.signal.aborted) return;
        cards = fallback.cards;
        if (cards.length > 0) {
          showToast(
            tr('All caught up. Loading full repertoire drill.', 'Al día en FSRS; cargando repaso completo.'),
            'info'
          );
        } else {
          showToast(
            tr(
              'No drill cards yet. Play moves on the board to add lines.',
              'Aún no hay tarjetas. Haz jugadas en el tablero para añadir líneas.'
            ),
            'info'
          );
        }
      }
      setDrillCards(cards);
      setDrillIdx(0);
      setDrillStatus('solving');
      setDrillHint([]);
      setDrillLastMove(null);
      setDrillStreak(0);
      setDrillHadMistake(false);
      if (cards[0]) setDrillFen(cards[0].fen);
      setTab('drill');
    } catch (err) {
      if (!isAbortError(err)) {
        showToast(
          tr('Could not load drill cards.', 'No se pudieron cargar las tarjetas de práctica.'),
          'err'
        );
      }
    }
  };

  const handleDrillMove = (from: string, to: string, promotion?: string) => {
    const card = activeDrillCard();
    if (!card || drillStatus() === 'solved') return;
    const uci = `${from}${to}${promotion ?? ''}`;
    const expected = card.solutionUci[0] ?? '';
    const chess = new Chess(drillFen());
    const mv = chess.move({ from, to, promotion: promotion ?? 'q' });
    if (!mv) return;

    if (uci === expected || uci.slice(0, 4) === expected.slice(0, 4)) {
      const nextStreak = drillHadMistake() ? 0 : drillStreak() + 1;
      setDrillFen(chess.fen());
      setDrillLastMove([from, to]);
      setDrillStatus('solved');
      setDrillHint([]);
      setDrillStreak(nextStreak);
      playChessSound('correct', soundOn());
      queueMicrotask(() => {
        triggerSpringPop(drillFeedbackEl);
        if (nextStreak >= 2) triggerSpringPop(drillStreakEl);
      });
    } else {
      // Trigger ChessboardSolid reset so the wrong piece snaps cleanly back to its square
      setDrillLastMove(null);
      setDrillStatus('wrong');
      setDrillHadMistake(true);
      setDrillStreak(0);
      playChessSound('wrong', soundOn());
      if (expected.length >= 4) {
        setDrillHint([{ from: expected.slice(0, 2), to: expected.slice(2, 4), brush: 'yellow' }]);
      }
      triggerErrorShake(drillBoardWrapEl);
      queueMicrotask(() => triggerErrorShake(drillFeedbackEl));
    }
  };

  const revealDrillHint = () => {
    const card = activeDrillCard();
    if (!card || drillStatus() === 'solved') return;
    const expected = card.solutionUci[0] ?? '';
    if (expected.length >= 4) {
      setDrillHint([{ from: expected.slice(0, 2), to: expected.slice(2, 4), brush: 'yellow' }]);
      setDrillHadMistake(true);
    }
  };

  const createRepertoire = async (): Promise<boolean> => {
    const trimmed = newRepName().trim();
    if (!trimmed) {
      triggerErrorShake(newRepInputEl);
      newRepInputEl?.focus();
      return false;
    }
    try {
      const res = await api.post<{ id: string }>('/api/repertoires', {
        name: trimmed,
        color: newRepColor(),
        description: tr('Personal repertoire', 'Repertorio personalizado'),
      });
      if (disposed) return false;
      setNewRepName('');
      await loadRepertoires();
      setSelectedRepId(res.id);
      showToast(tr('Repertoire created.', 'Repertorio creado.'), 'ok');
      return true;
    } catch {
      showToast(tr('Could not create repertoire.', 'No se pudo crear el repertorio.'), 'err');
      return false;
    }
  };

  const deleteRepertoire = async (id: string) => {
    try {
      await api.delete(`/api/repertoires/${id}`);
      if (disposed) return;
      setMasteryByRep((prev) => {
        const next = { ...prev };
        delete next[id];
        return next;
      });
      setSelectedRepId('');
      setActiveRep(null);
      setNodes([]);
      setActiveRepCards([]);
      await loadRepertoires();
      showToast(tr('Repertoire deleted.', 'Repertorio eliminado.'), 'info');
    } catch {
      showToast(tr('Could not delete repertoire.', 'No se pudo eliminar el repertorio.'), 'err');
    }
  };

  const drillStatusText = createMemo(() => {
    if (drillStatus() === 'solved')
      return tr('Exact match! Rate recall below.', '¡Jugada exacta! Califica tu recuerdo.');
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
    const hasTags = (currentNode()?.planTags?.length ?? 0) > 0;
    return (Boolean(comment) && comment !== desc) || hasTags;
  });

  const showCommentText = createMemo(() => {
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
                      const cachedMastery = () => masteryByRep()[r.id];
                      const dueCount = () => cachedMastery()?.due ?? r.dueCount ?? 0;
                      const posCount = () => r.nodeCount ?? 0;
                      return (
                        <div
                          data-active={active() ? 'true' : 'false'}
                          class="dc-row-card min-w-0 overflow-hidden space-y-1.5"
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
                            <DuBadge
                              tone={dueCount() > 0 ? 'primary' : 'success'}
                              size="xs"
                              mono
                              title={tr('Due FSRS cards', 'Tarjetas FSRS pendientes')}
                            >
                              {dueCount()}
                            </DuBadge>
                          </button>

                          <div class="flex min-w-0 items-center justify-between gap-2 text-[11.5px] text-[var(--text-muted)]">
                            <span class="truncate tabular-nums">
                              {posCount()}{' '}
                              {posCount() === 1 ? tr('position', 'posición') : tr('positions', 'posiciones')}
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

                          <Show when={cachedMastery()?.total ? cachedMastery() : undefined}>
                            {(stats) => (
                              <div
                                class="h-[3px] w-full overflow-hidden rounded-full"
                                style={{
                                  background:
                                    'color-mix(in oklab, var(--md-sys-color-on-surface) 10%, transparent)',
                                }}
                                aria-hidden="true"
                              >
                                <div
                                  class="h-full w-full origin-left rounded-full"
                                  style={{
                                    background: 'var(--state-good)',
                                    transform: `scaleX(${stats().pct / 100})`,
                                    transition:
                                      'transform calc(240ms * var(--motion-scale, 1)) var(--ease-crisp)',
                                  }}
                                />
                              </div>
                            )}
                          </Show>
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
              lastMove={treeLastMove()}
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
                        <div class="flex items-center gap-2 min-w-0">
                          <span
                            class="inline-block h-2.5 w-2.5 shrink-0 rounded-full"
                            style={{
                              background: rep().color === 'white' ? '#f4f2ec' : '#1e2127',
                              border: SIDE_DOT_BORDER,
                            }}
                            aria-hidden="true"
                          />
                          <h3 class="text-[14px] font-semibold text-[var(--text-primary)] truncate m-0">
                            {rep().name}
                          </h3>
                        </div>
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
                          onClick={() => void copyTextGuarded(currentNode()?.fen ?? START_FEN)}
                        />
                        <Show when={!isSeededRepertoire(rep().id)}>
                          <DuHoldButton
                            compact
                            label={tr('Delete', 'Eliminar')}
                            confirmedLabel={tr('Deleted', 'Eliminado')}
                            icon={() => <Trash2 class="h-3.5 w-3.5" aria-hidden="true" />}
                            title={tr('Hold to delete repertoire', 'Mantén para eliminar repertorio')}
                            onConfirm={() => void deleteRepertoire(rep().id)}
                          />
                        </Show>
                      </div>
                    </div>

                    {/* Repertoire FSRS Mastery Bar (due / learned / total) */}
                    <div
                      class="rounded-[10px] px-3 py-2.5 space-y-2"
                      style={{
                        background: 'var(--bg-elevated)',
                        'box-shadow': '0 0 0 1px var(--border-subtle) inset',
                      }}
                    >
                      <div class="flex items-center justify-between gap-2 text-[11.5px]">
                        <span class="font-medium text-[var(--text-secondary)]">
                          {tr('Mastery', 'Dominio FSRS')}
                        </span>
                        <span
                          class="font-semibold tabular-nums"
                          style={{
                            color:
                              activeMastery().total > 0 && activeMastery().pct === 100
                                ? 'var(--state-good)'
                                : 'var(--text-primary)',
                          }}
                        >
                          <DuRollingNumber value={activeMastery().pct} suffix="%" />
                        </span>
                      </div>

                      <div
                        role="progressbar"
                        aria-label={tr('Repertoire mastery progress', 'Progreso de dominio del repertorio')}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-valuenow={activeMastery().pct}
                        class="relative h-[6px] w-full overflow-hidden rounded-full"
                        style={{
                          background:
                            activeMastery().due > 0
                              ? 'color-mix(in oklab, var(--accent) 22%, transparent)'
                              : 'color-mix(in oklab, var(--md-sys-color-on-surface) 10%, transparent)',
                        }}
                      >
                        <div
                          class="h-full w-full origin-left rounded-full"
                          style={{
                            background: 'var(--state-good)',
                            transform: `scaleX(${activeMastery().total > 0 ? activeMastery().learned / activeMastery().total : 0})`,
                            transition: 'transform calc(260ms * var(--motion-scale, 1)) var(--ease-crisp)',
                            'will-change': 'transform',
                          }}
                        />
                      </div>

                      <div class="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[11px] text-[var(--text-muted)] tabular-nums">
                        <span class="inline-flex items-center gap-1.5">
                          <span
                            class="inline-block h-1.5 w-1.5 rounded-full shrink-0"
                            style={{
                              background: activeMastery().due > 0 ? 'var(--accent)' : 'var(--text-muted)',
                            }}
                            aria-hidden="true"
                          />
                          <strong class="text-[var(--text-primary)] font-semibold">
                            <DuRollingNumber value={activeMastery().due} />
                          </strong>{' '}
                          {tr('due', 'pendientes')}
                        </span>
                        <span class="inline-flex items-center gap-1.5">
                          <span
                            class="inline-block h-1.5 w-1.5 rounded-full shrink-0"
                            style={{ background: 'var(--state-good)' }}
                            aria-hidden="true"
                          />
                          <strong class="text-[var(--text-primary)] font-semibold">
                            <DuRollingNumber value={activeMastery().learned} />
                          </strong>{' '}
                          {tr('learned', 'dominadas')}
                        </span>
                        <span class="inline-flex items-center gap-1">
                          <strong class="text-[var(--text-primary)] font-semibold">
                            <DuRollingNumber value={activeMastery().total} />
                          </strong>{' '}
                          {tr('total', 'total')}
                        </span>
                      </div>
                    </div>

                    <div
                      class="space-y-1.5 pt-2.5"
                      style={{ 'border-block-start': '1px solid var(--border-subtle)' }}
                    >
                      <div class="flex items-center justify-between gap-2">
                        <span class="text-[11px] font-medium text-[var(--text-muted)]">
                          {tr('Current line', 'Línea actual')}
                        </span>
                        <Show when={pathToCurrent().length > 1}>
                          <button
                            type="button"
                            onClick={() => {
                              const root = pathToCurrent()[0];
                              if (root) {
                                setCurrentNodeId(root.id);
                              }
                            }}
                            class="dc-tool-btn dc-tool-btn--compact"
                            style={{ 'block-size': '22px', padding: '0 6px', 'font-size': '11px' }}
                          >
                            <RotateCcw class="h-3 w-3" aria-hidden="true" />
                            <span>{tr('Start', 'Inicio')}</span>
                          </button>
                        </Show>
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
                                  playChessSound('move', soundOn());
                                }}
                                class="dc-tool-btn dc-tool-btn--tonal"
                                style={{ 'font-family': 'var(--app-mono-font)' }}
                              >
                                <span
                                  class="inline-block h-1.5 w-1.5 rounded-full shrink-0"
                                  style={{
                                    background: c.isMainline ? 'var(--state-good)' : 'var(--engine-maia)',
                                  }}
                                  aria-hidden="true"
                                />
                                <span>{formatSan(c.moveSan ?? '', notation())}</span>
                              </button>
                            )}
                          </For>
                        </div>
                      </Show>
                    </div>

                    <Show when={showKeyIdea()}>
                      <DuPrettyDetails
                        open
                        icon={() => (
                          <BookMarked class="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />
                        )}
                        summary={tr('Key idea', 'Idea estratégica')}
                      >
                        <div class="space-y-2 pt-1">
                          <Show when={showCommentText()}>
                            <p class="text-[12.5px] text-[var(--text-primary)] m-0 leading-relaxed">
                              {currentNode()?.comment}
                            </p>
                          </Show>
                          <Show when={(currentNode()?.planTags?.length ?? 0) > 0}>
                            <div class="flex flex-wrap gap-1">
                              <For each={currentNode()?.planTags ?? []}>
                                {(tag) => (
                                  <DuTag tone="neutral" size="xs">
                                    {tag}
                                  </DuTag>
                                )}
                              </For>
                            </div>
                          </Show>
                        </div>
                      </DuPrettyDetails>
                    </Show>

                    <div class="flex flex-wrap items-center gap-2 pt-1">
                      <DuAsyncButton
                        label={
                          activeMastery().due > 0
                            ? tr(
                                `Practice (${activeMastery().due} due)`,
                                `Practicar (${activeMastery().due} pend.)`
                              )
                            : tr('Practice Repertoire', 'Practicar repertorio')
                        }
                        loadingLabel={tr('Loading drill…', 'Cargando práctica…')}
                        successLabel={tr('Ready', 'Listo')}
                        icon={() => <Play class="h-3.5 w-3.5" aria-hidden="true" />}
                        onAction={() => startDrill(rep().id)}
                        class="style-7 slim rounded primary-container on-primary-container-text flex-1 justify-center anim-ripple"
                      />
                      <button
                        type="button"
                        onPointerEnter={() => prefetchDestination('analyze')}
                        onClick={handleOpenRepertoireInAnalyze}
                        class="dc-tool-btn dc-tool-btn--tonal shrink-0"
                      >
                        <Microscope class="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{tr('Open in Analyze', 'Abrir en Analizar')}</span>
                      </button>
                    </div>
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
                lastMove={drillLastMove()}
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
                <div class="space-y-3">
                  <p class="text-[12.5px] text-[var(--text-secondary)] m-0">
                    {tr(
                      'Pick a repertoire in My Repertoires to start spaced-repetition practice.',
                      'Selecciona un repertorio en Mis repertorios para iniciar tu sesión FSRS.'
                    )}
                  </p>
                  <button
                    type="button"
                    onClick={() => setTab('repertoires')}
                    class="dc-tool-btn dc-tool-btn--tonal"
                  >
                    {tr('Browse Repertoires', 'Ver repertorios')}
                  </button>
                </div>
              }
            >
              {(card) => (
                <>
                  {/* Drill Progress & Momentum Strip */}
                  <div class="space-y-2">
                    <div class="flex flex-wrap items-center justify-between gap-2 text-[12px] text-[var(--text-muted)] tabular-nums">
                      <span>
                        {tr('Card', 'Tarjeta')} <DuRollingNumber value={drillIdx() + 1} /> /{' '}
                        {drillCards().length}
                      </span>
                      <div class="flex items-center gap-1.5">
                        <Show when={drillStreak() >= 2}>
                          <span ref={drillStreakEl} class="inline-flex">
                            <DuBadge tone="success" size="xs" mono>
                              <DuRollingNumber value={drillStreak()} suffix={tr(' streak', ' racha')} />
                            </DuBadge>
                          </span>
                        </Show>
                        <DuBadge tone="neutral" size="xs" mono>
                          {tr('Reps:', 'Repasos:')} <DuRollingNumber value={card().reps} />
                        </DuBadge>
                      </div>
                    </div>
                    <div
                      class="h-[5px] w-full overflow-hidden rounded-full"
                      style={{ background: 'var(--bg-elevated)' }}
                      role="progressbar"
                      aria-label={tr('Drill session progress', 'Progreso de la sesión FSRS')}
                      aria-valuemin={0}
                      aria-valuemax={drillCards().length}
                      aria-valuenow={drillIdx() + (drillStatus() === 'solved' ? 1 : 0)}
                    >
                      <div
                        class="h-full w-full origin-left rounded-full"
                        style={{
                          background: 'var(--accent)',
                          transform: `scaleX(${drillProgressRatio()})`,
                          transition: 'transform calc(220ms * var(--motion-scale, 1)) var(--ease-crisp)',
                          'will-change': 'transform',
                        }}
                      />
                    </div>
                  </div>

                  <div class="flex items-start justify-between gap-2">
                    <div class="min-w-0">
                      <h3 class="text-[14px] font-semibold text-[var(--text-primary)] m-0">{card().title}</h3>
                      <p class="text-[12.5px] text-[var(--text-secondary)] mt-1 m-0">
                        <DuSlotText text={drillStatusText()} />
                      </p>
                    </div>
                    <div class="flex items-center gap-1 shrink-0">
                      <Show when={drillStatus() !== 'solved'}>
                        <button
                          type="button"
                          onClick={revealDrillHint}
                          title={tr('Show move hint', 'Mostrar pista de jugada')}
                          aria-label={tr('Show hint', 'Mostrar pista')}
                          class="dc-tool-btn dc-tool-btn--icon dc-tool-btn--tonal"
                        >
                          <Lightbulb class="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </Show>
                      <DuIconSwapButton
                        icon={() => <Copy class="h-3.5 w-3.5" aria-hidden="true" />}
                        iconOnly
                        title={tr('Copy position FEN', 'Copiar FEN actual')}
                        ariaLabel={tr('Copy drill FEN', 'Copiar FEN de práctica')}
                        class="dc-tool-btn dc-tool-btn--icon dc-tool-btn--tonal"
                        onClick={() => void copyTextGuarded(drillFen())}
                      />
                      <button
                        type="button"
                        onPointerEnter={() => prefetchDestination('analyze')}
                        onClick={() =>
                          openInAnalysis({
                            fen: drillFen(),
                            title: card().title,
                            newTab: true,
                          })
                        }
                        title={tr('Open in Analyze', 'Abrir en Analizar')}
                        class="dc-tool-btn dc-tool-btn--compact dc-tool-btn--tonal"
                      >
                        <Microscope class="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{tr('Analyze', 'Analizar')}</span>
                      </button>
                    </div>
                  </div>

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
                          <strong style={{ 'font-family': 'var(--app-mono-font)' }}>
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
                            disabled={drillSubmitting()}
                            onClick={() => void submitDrillGrade(1)}
                            class="dc-tool-btn justify-center flex-col gap-0.5 py-1.5"
                            style={{
                              'block-size': 'auto',
                              background: 'color-mix(in oklab, var(--state-danger) 15%, var(--bg-elevated))',
                              color: 'var(--state-danger)',
                            }}
                          >
                            <span class="inline-flex items-center gap-1">
                              <span>{tr('Again', 'Otra vez')}</span>
                              <kbd class="dc-kbd">1</kbd>
                            </span>
                            <span class="text-[10px] opacity-75 tabular-nums">{gradePreviews()[1]}</span>
                          </button>
                          <button
                            type="button"
                            disabled={drillSubmitting()}
                            onClick={() => void submitDrillGrade(2)}
                            class="dc-tool-btn dc-tool-btn--tonal justify-center flex-col gap-0.5 py-1.5"
                            style={{ 'block-size': 'auto' }}
                          >
                            <span class="inline-flex items-center gap-1">
                              <span>{tr('Hard', 'Difícil')}</span>
                              <kbd class="dc-kbd">2</kbd>
                            </span>
                            <span class="text-[10px] opacity-70 tabular-nums">{gradePreviews()[2]}</span>
                          </button>
                          <button
                            type="button"
                            disabled={drillSubmitting()}
                            onClick={() => void submitDrillGrade(3)}
                            class="style-7 slim rounded primary-container on-primary-container-text justify-center flex-col gap-0.5 py-1.5 anim-ripple"
                            style={{ 'block-size': 'auto' }}
                          >
                            <span class="inline-flex items-center gap-1">
                              <span>{tr('Good', 'Bien')}</span>
                              <kbd class="dc-kbd">3</kbd>
                            </span>
                            <span class="text-[10px] opacity-80 tabular-nums">{gradePreviews()[3]}</span>
                          </button>
                          <button
                            type="button"
                            disabled={drillSubmitting()}
                            onClick={() => void submitDrillGrade(4)}
                            class="dc-tool-btn justify-center flex-col gap-0.5 py-1.5"
                            style={{
                              'block-size': 'auto',
                              background: 'color-mix(in oklab, var(--state-good) 15%, var(--bg-elevated))',
                              color: 'var(--state-good)',
                            }}
                          >
                            <span class="inline-flex items-center gap-1">
                              <span>{tr('Easy', 'Fácil')}</span>
                              <kbd class="dc-kbd">4</kbd>
                            </span>
                            <span class="text-[10px] opacity-75 tabular-nums">{gradePreviews()[4]}</span>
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
