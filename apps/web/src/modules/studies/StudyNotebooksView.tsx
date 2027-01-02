import type { StudyChapter, StudyRecord } from '@escaque/shared';
import { Chess } from 'chess.js';
import {
  BookMarked,
  Check,
  Copy,
  FileText,
  FlipVertical2,
  Microscope,
  Plus,
  RotateCcw,
  Save,
  Trash2,
} from 'lucide-solid';
import { createEffect, createMemo, createSignal, For, onCleanup, onMount, Show } from 'solid-js';
import { ChessboardSolid } from '../../components/board/ChessboardSolid';
import {
  DuAsyncButton,
  DuBadge,
  DuHoldButton,
  DuIconSwapButton,
  DuPrettyDetails,
  DuRollingNumber,
  DuSkeletonReveal,
  triggerErrorShake,
} from '../../components/devand/DevandPrimitives';
import { api, apiRequest, isAbortError } from '../../lib/api';
import { tr } from '../../lib/i18n';
import { playChessSound } from '../../lib/sound';
import { boardPrefs, openInAnalysis, showToast } from '../../store/appStore';

const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

export interface StudyNotebooksViewProps {
  onCountChange?: (count: number) => void;
}

export function StudyNotebooksView(props: StudyNotebooksViewProps) {
  const soundOn = () => boardPrefs().soundEnabled;

  let disposed = false;
  let studiesAbort: AbortController | null = null;
  let studyDetailAbort: AbortController | null = null;
  let newStudyInputEl: HTMLInputElement | undefined;
  let newChapInputEl: HTMLInputElement | undefined;

  const [loadingStudies, setLoadingStudies] = createSignal(true);
  const [loadingChapters, setLoadingChapters] = createSignal(false);
  const [studiesError, setStudiesError] = createSignal('');
  const [studies, setStudies] = createSignal<StudyRecord[]>([]);
  const [selectedStudyId, setSelectedStudyId] = createSignal('');
  const [chapters, setChapters] = createSignal<StudyChapter[]>([]);
  const [activeChapter, setActiveChapter] = createSignal<StudyChapter | null>(null);
  const [newStudyTitle, setNewStudyTitle] = createSignal('');
  const [newChapTitle, setNewChapTitle] = createSignal('');
  const [chapNotes, setChapNotes] = createSignal('');

  // Interactive chapter study board state
  const [boardFen, setBoardFen] = createSignal(START_FEN);
  const [boardOrientation, setBoardOrientation] = createSignal<'white' | 'black'>('white');
  const [boardLastMove, setBoardLastMove] = createSignal<[string, string] | null>(null);
  const [boardMovesSan, setBoardMovesSan] = createSignal<string[]>([]);

  const selectedStudy = createMemo(() => studies().find((s) => s.id === selectedStudyId()) ?? null);

  const selectChapter = (ch: StudyChapter | null) => {
    setActiveChapter(ch);
    if (!ch) {
      setChapNotes('');
      setBoardFen(START_FEN);
      setBoardOrientation('white');
      setBoardLastMove(null);
      setBoardMovesSan([]);
      return;
    }
    setChapNotes(ch.notes);
    setBoardFen(ch.initialFen || START_FEN);
    setBoardOrientation(ch.playerColor === 'black' ? 'black' : 'white');
    setBoardLastMove(null);
    setBoardMovesSan([]);
  };

  const loadStudies = async () => {
    studiesAbort?.abort();
    const ac = new AbortController();
    studiesAbort = ac;
    setStudiesError('');
    try {
      const res = await apiRequest<{ studies: StudyRecord[] }>('/api/studies', { signal: ac.signal });
      if (disposed || ac.signal.aborted) return;
      setStudies(res.studies);
      props.onCountChange?.(res.studies.length);
      const currentId = selectedStudyId();
      if (!currentId && res.studies[0]) {
        setSelectedStudyId(res.studies[0].id);
      } else if (currentId && !res.studies.some((s) => s.id === currentId)) {
        setSelectedStudyId(res.studies[0]?.id ?? '');
      }
    } catch (err) {
      if (!isAbortError(err) && !disposed) {
        setStudiesError(
          err instanceof Error
            ? err.message
            : tr('Could not load study notebooks.', 'No se pudieron cargar los cuadernos de estudio.')
        );
      }
    } finally {
      if (!disposed && !ac.signal.aborted) setLoadingStudies(false);
    }
  };

  const loadStudyDetail = async (id: string, preferredChapterId?: string) => {
    if (!id) return;
    studyDetailAbort?.abort();
    const ac = new AbortController();
    studyDetailAbort = ac;
    setLoadingChapters(true);
    try {
      const res = await apiRequest<{ study: StudyRecord; chapters: StudyChapter[] }>(`/api/studies/${id}`, {
        signal: ac.signal,
      });
      if (disposed || ac.signal.aborted) return;
      setChapters(res.chapters);
      const targetId = preferredChapterId ?? activeChapter()?.id;
      const chosen =
        (targetId ? res.chapters.find((c) => c.id === targetId) : undefined) ?? res.chapters[0] ?? null;
      selectChapter(chosen);
    } catch (err) {
      if (!isAbortError(err) && !disposed) {
        showToast(
          err instanceof Error
            ? err.message
            : tr('Could not load study chapters.', 'No se pudieron cargar los capítulos.'),
          'err'
        );
      }
    } finally {
      if (!disposed && !ac.signal.aborted) setLoadingChapters(false);
    }
  };

  onMount(() => {
    void loadStudies();
    onCleanup(() => {
      disposed = true;
      studiesAbort?.abort();
      studyDetailAbort?.abort();
    });
  });

  createEffect(() => {
    const id = selectedStudyId();
    if (id) {
      void loadStudyDetail(id);
    } else {
      setChapters([]);
      selectChapter(null);
    }
  });

  const createStudy = async (): Promise<boolean> => {
    const title = newStudyTitle().trim();
    if (!title) {
      triggerErrorShake(newStudyInputEl);
      newStudyInputEl?.focus();
      return false;
    }
    try {
      const res = await api.post<StudyRecord>('/api/studies', { title });
      if (disposed) return false;
      setNewStudyTitle('');
      await loadStudies();
      setSelectedStudyId(res.id);
      showToast(tr('Study notebook created.', 'Cuaderno de estudio creado.'), 'ok');
      return true;
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : tr('Could not create study.', 'No se pudo crear el cuaderno.'),
        'err'
      );
      return false;
    }
  };

  const addChapter = async (): Promise<boolean> => {
    const studyId = selectedStudyId();
    if (!studyId) return false;
    const title = newChapTitle().trim();
    if (!title) {
      triggerErrorShake(newChapInputEl);
      newChapInputEl?.focus();
      return false;
    }
    try {
      const created = await api.post<StudyChapter>(`/api/studies/${studyId}/chapters`, {
        title,
        initialFen: START_FEN,
      });
      if (disposed) return false;
      setNewChapTitle('');
      setStudies((list) =>
        list.map((s) => (s.id === studyId ? { ...s, chapterCount: (s.chapterCount ?? 0) + 1 } : s))
      );
      await loadStudyDetail(studyId, created.id);
      showToast(tr('Chapter added.', 'Capítulo añadido.'), 'ok');
      return true;
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : tr('Could not add chapter.', 'No se pudo añadir el capítulo.'),
        'err'
      );
      return false;
    }
  };

  const saveNotes = async (chapterId: string): Promise<boolean> => {
    try {
      const updated = await api.patch<StudyChapter>(`/api/studies/chapters/${chapterId}`, {
        notes: chapNotes(),
      });
      if (disposed) return false;
      setChapters((list) => list.map((c) => (c.id === updated.id ? updated : c)));
      setActiveChapter(updated);
      setChapNotes(updated.notes);
      showToast(tr('Chapter notes saved.', 'Notas guardadas.'), 'ok');
      return true;
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : tr('Could not save notes.', 'No se pudieron guardar las notas.'),
        'err'
      );
      return false;
    }
  };

  const saveChapterBoardPosition = async (chapterId: string): Promise<boolean> => {
    const nextFen = boardFen();
    const nextColor = boardOrientation();
    try {
      const updated = await api.patch<StudyChapter>(`/api/studies/chapters/${chapterId}`, {
        initialFen: nextFen,
        playerColor: nextColor,
      });
      if (disposed) return false;
      setChapters((list) => list.map((c) => (c.id === updated.id ? updated : c)));
      setActiveChapter(updated);
      setBoardLastMove(null);
      setBoardMovesSan([]);
      showToast(tr('Chapter position updated.', 'Posición del capítulo actualizada.'), 'ok');
      return true;
    } catch (err) {
      showToast(
        err instanceof Error
          ? err.message
          : tr('Could not update position.', 'No se pudo actualizar la posición.'),
        'err'
      );
      return false;
    }
  };

  const deleteSelectedStudy = async () => {
    const id = selectedStudyId();
    if (!id) return;
    try {
      await api.delete(`/api/studies/${id}`);
      if (disposed) return;
      setSelectedStudyId('');
      setChapters([]);
      selectChapter(null);
      await loadStudies();
      showToast(tr('Study deleted.', 'Estudio eliminado.'), 'info');
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : tr('Could not delete study.', 'No se pudo eliminar el estudio.'),
        'err'
      );
    }
  };

  const copyToClipboard = async (text: string, okMsg: string) => {
    if (!text) return;
    try {
      if (!navigator.clipboard?.writeText) {
        throw new Error('Clipboard API unavailable');
      }
      await navigator.clipboard.writeText(text);
      showToast(okMsg, 'ok');
    } catch {
      showToast(tr('Could not access clipboard.', 'No se pudo acceder al portapapeles.'), 'info');
    }
  };

  const handleBoardMove = (from: string, to: string, promotion?: string) => {
    try {
      const c = new Chess(boardFen());
      const mv = c.move({ from, to, promotion: promotion ?? 'q' });
      if (!mv) return;
      setBoardFen(c.fen());
      setBoardLastMove([mv.from, mv.to]);
      setBoardMovesSan((prev) => [...prev, mv.san]);
      playChessSound(mv.captured ? 'capture' : 'move', soundOn());
    } catch {
      // ignore invalid move
    }
  };

  const resetChapterBoard = () => {
    const ch = activeChapter();
    setBoardFen(ch?.initialFen || START_FEN);
    setBoardLastMove(null);
    setBoardMovesSan([]);
  };

  const notesDirty = createMemo(() => {
    const ch = activeChapter();
    return Boolean(ch && chapNotes() !== ch.notes);
  });

  const boardModified = createMemo(() => {
    const ch = activeChapter();
    if (!ch) return false;
    return boardFen() !== (ch.initialFen || START_FEN);
  });

  const effectivePgn = createMemo(() => {
    const ch = activeChapter();
    if (!ch) return '';
    if (ch.pgn?.trim()) return ch.pgn.trim();
    const played = boardMovesSan();
    if (played.length === 0) return '';
    return played.map((san, idx) => (idx % 2 === 0 ? `${Math.floor(idx / 2) + 1}. ${san}` : san)).join(' ');
  });

  return (
    <div class="grid grid-cols-1 items-start gap-4 lg:grid-cols-12">
      <div class="lg:col-span-4">
        <section class="content-box surface-container-low" style={{ padding: '16px', gap: '12px' }}>
          <div class="flex items-center justify-between gap-2">
            <span class="text-[13px] font-semibold text-[var(--text-primary)]">
              {tr('Study notebooks', 'Cuadernos de estudio')}
            </span>
            <Show when={studies().length > 0}>
              <DuBadge tone="neutral" size="xs" mono>
                <DuRollingNumber value={studies().length} />
              </DuBadge>
            </Show>
          </div>

          <DuSkeletonReveal
            loading={loadingStudies()}
            variant="list"
            rows={4}
            ariaLabel={tr('Loading study notebooks…', 'Cargando cuadernos de estudio…')}
          >
            <Show
              when={studies().length > 0}
              fallback={
                <div class="rounded-[10px] bg-[var(--bg-elevated)] p-4 text-center space-y-2">
                  <div class="mx-auto flex h-8 w-8 items-center justify-center rounded-[8px] bg-[var(--bg-surface)] text-[var(--text-secondary)]">
                    <BookMarked class="h-4 w-4" aria-hidden="true" />
                  </div>
                  <p class="m-0 text-[12px] text-[var(--text-secondary)] leading-relaxed">
                    {studiesError() ||
                      tr(
                        'No study notebooks yet. Create one below to organize lines and chapters.',
                        'Aún no tienes cuadernos. Crea uno abajo para organizar variantes y capítulos.'
                      )}
                  </p>
                  <Show when={studiesError()}>
                    <button
                      type="button"
                      onClick={() => {
                        setLoadingStudies(true);
                        void loadStudies();
                      }}
                      class="dc-tool-btn dc-tool-btn--tonal"
                    >
                      <RotateCcw class="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{tr('Retry', 'Reintentar')}</span>
                    </button>
                  </Show>
                </div>
              }
            >
              <div class="max-h-[260px] lg:max-h-[380px] overflow-y-auto space-y-1">
                <For each={studies()}>
                  {(s, idx) => {
                    const isSelected = () => s.id === selectedStudyId();
                    return (
                      <button
                        type="button"
                        onClick={() => setSelectedStudyId(s.id)}
                        data-active={isSelected() ? 'true' : 'false'}
                        aria-pressed={isSelected() ? 'true' : 'false'}
                        aria-current={isSelected() ? 'true' : undefined}
                        class="dc-row-card flex w-full min-w-0 items-center justify-between gap-2 text-left cursor-pointer"
                        style={{
                          padding: '8px 10px',
                          background: isSelected() ? undefined : 'transparent',
                          ...(idx() > 5
                            ? {
                                'content-visibility': 'auto',
                                'contain-intrinsic-size': 'auto 48px',
                              }
                            : {}),
                        }}
                      >
                        <span class="truncate text-[13px] font-medium text-[var(--text-primary)] min-w-0">
                          {s.title}
                        </span>
                        <DuBadge tone={isSelected() ? 'primary' : 'neutral'} size="xs" mono class="shrink-0">
                          {s.chapterCount ?? 0}
                        </DuBadge>
                      </button>
                    );
                  }}
                </For>
              </div>
            </Show>
          </DuSkeletonReveal>

          <div class="flex items-center gap-2 pt-1">
            <input
              ref={newStudyInputEl}
              type="text"
              autocomplete="off"
              aria-label={tr('New study title', 'Título del nuevo estudio')}
              value={newStudyTitle()}
              onInput={(e) => setNewStudyTitle(e.currentTarget.value)}
              onKeyDown={(e) => e.key === 'Enter' && void createStudy()}
              placeholder={tr('New study…', 'Nuevo estudio…')}
              class="style-2 min-w-0 flex-1"
            />
            <DuAsyncButton
              compact
              label={tr('Create', 'Crear')}
              loadingLabel={tr('Creating…', 'Creando…')}
              successLabel={tr('Added', 'Listo')}
              icon={() => <Plus class="h-3.5 w-3.5" aria-hidden="true" />}
              onAction={createStudy}
              class="style-7 slim rounded primary-container on-primary-container-text shrink-0 anim-ripple"
            />
          </div>

          <Show when={selectedStudyId()}>
            <DuHoldButton
              label={tr('Hold to delete study', 'Mantén para borrar estudio')}
              confirmedLabel={tr('Study deleted', 'Estudio eliminado')}
              icon={() => <Trash2 class="h-3.5 w-3.5" aria-hidden="true" />}
              onConfirm={() => void deleteSelectedStudy()}
              class="w-full justify-center py-2 text-xs"
            />
          </Show>
        </section>
      </div>

      <section
        class="content-box surface-container-low lg:col-span-8"
        style={{ padding: '16px', gap: '14px' }}
      >
        <Show
          when={selectedStudyId() || loadingStudies()}
          fallback={
            <div class="flex flex-col items-center justify-center gap-2.5 py-10 text-center">
              <div class="flex h-10 w-10 items-center justify-center rounded-[10px] bg-[var(--bg-elevated)] text-[var(--text-secondary)]">
                <BookMarked class="h-5 w-5" aria-hidden="true" />
              </div>
              <div class="text-[14px] font-semibold text-[var(--text-primary)]">
                {tr('Select or create a study notebook', 'Selecciona o crea un cuaderno de estudio')}
              </div>
              <p class="m-0 max-w-sm text-[12.5px] text-[var(--text-secondary)] leading-relaxed">
                {tr(
                  'Group key positions, opening plans, and endgame chapters with an interactive board and persistent notes.',
                  'Agrupa posiciones clave, planes de apertura y capítulos de finales con tablero interactivo y notas persistentes.'
                )}
              </p>
            </div>
          }
        >
          <Show when={selectedStudy()}>
            {(study) => (
              <div class="flex flex-wrap items-center justify-between gap-2.5 border-b border-[var(--border-subtle)] pb-3">
                <div class="flex items-center gap-2 min-w-0">
                  <h3 class="m-0 truncate text-[14px] font-semibold text-[var(--text-primary)]">
                    {study().title}
                  </h3>
                  <DuBadge tone="neutral" size="xs" mono>
                    <DuRollingNumber value={chapters().length} /> {tr('ch.', 'cap.')}
                  </DuBadge>
                </div>

                <div class="flex flex-wrap items-center gap-2">
                  <input
                    ref={newChapInputEl}
                    type="text"
                    autocomplete="off"
                    aria-label={tr('New chapter title', 'Título del nuevo capítulo')}
                    value={newChapTitle()}
                    onInput={(e) => setNewChapTitle(e.currentTarget.value)}
                    onKeyDown={(e) => e.key === 'Enter' && void addChapter()}
                    placeholder={tr('Chapter title…', 'Título del capítulo…')}
                    class="style-2"
                    style={{ 'min-block-size': '30px', padding: '4px 10px' }}
                  />
                  <DuAsyncButton
                    compact
                    label={tr('Add', 'Añadir')}
                    loadingLabel={tr('Adding…', 'Añadiendo…')}
                    successLabel={tr('Added', 'Añadido')}
                    icon={() => <Plus class="h-3.5 w-3.5" aria-hidden="true" />}
                    onAction={addChapter}
                    class="style-7 slim rounded primary-container on-primary-container-text anim-ripple"
                  />
                </div>
              </div>
            )}
          </Show>

          <Show when={chapters().length > 0}>
            <ol
              aria-label={tr('Study chapters', 'Capítulos del estudio')}
              class="m-0 flex list-none flex-wrap items-center gap-1.5 p-0"
            >
              <For each={chapters()}>
                {(ch) => {
                  const isSelected = () => activeChapter()?.id === ch.id;
                  return (
                    <li>
                      <button
                        type="button"
                        aria-pressed={isSelected() ? 'true' : 'false'}
                        aria-current={isSelected() ? 'true' : undefined}
                        onClick={() => selectChapter(ch)}
                        class="dc-filter-pill gap-1.5 tabular-nums"
                      >
                        <span class="opacity-65">{ch.chapterOrder}.</span>
                        <span class="max-w-[180px] truncate">{ch.title}</span>
                      </button>
                    </li>
                  );
                }}
              </For>
            </ol>
          </Show>

          <DuSkeletonReveal
            loading={loadingStudies() || loadingChapters()}
            variant="card"
            rows={5}
            ariaLabel={tr('Loading study chapters…', 'Cargando capítulos del estudio…')}
          >
            <Show
              when={activeChapter()}
              fallback={
                <div class="rounded-[10px] bg-[var(--bg-elevated)] p-6 text-center space-y-1.5">
                  <div class="text-[13px] font-medium text-[var(--text-primary)]">
                    {tr('No chapters in this study yet', 'Este estudio aún no tiene capítulos')}
                  </div>
                  <p class="text-[12px] text-[var(--text-muted)] m-0">
                    {tr(
                      'Add a chapter above to start taking structured chess notes and exploring positions.',
                      'Añade un capítulo arriba para tomar notas estructuradas y explorar posiciones.'
                    )}
                  </p>
                </div>
              }
            >
              {(ch) => (
                <div class="space-y-3.5">
                  <div class="flex flex-wrap items-center justify-between gap-2">
                    <div class="flex items-center gap-2 min-w-0">
                      <DuBadge tone="primary" size="xs" mono>
                        #{ch().chapterOrder}
                      </DuBadge>
                      <h4 class="text-[14px] font-semibold text-[var(--text-primary)] truncate m-0">
                        {ch().title}
                      </h4>
                      <Show when={notesDirty()}>
                        <DuBadge tone="warning" size="xs">
                          {tr('Unsaved', 'Sin guardar')}
                        </DuBadge>
                      </Show>
                    </div>
                    <div class="flex flex-wrap items-center gap-1.5">
                      <DuIconSwapButton
                        label="FEN"
                        swappedLabel={tr('Copied', 'Copiado')}
                        icon={() => <Copy class="h-3.5 w-3.5" aria-hidden="true" />}
                        class="dc-tool-btn dc-tool-btn--compact dc-tool-btn--tonal"
                        onClick={() => copyToClipboard(boardFen(), tr('FEN copied.', 'FEN copiada.'))}
                      />
                      <Show when={effectivePgn()}>
                        <DuIconSwapButton
                          label="PGN"
                          swappedLabel={tr('Copied', 'Copiado')}
                          icon={() => <FileText class="h-3.5 w-3.5" aria-hidden="true" />}
                          class="dc-tool-btn dc-tool-btn--compact dc-tool-btn--tonal"
                          onClick={() => copyToClipboard(effectivePgn(), tr('PGN copied.', 'PGN copiado.'))}
                        />
                      </Show>
                      <button
                        type="button"
                        onClick={() =>
                          openInAnalysis({
                            pgn: effectivePgn() || undefined,
                            fen: boardFen(),
                            title: ch().title,
                            newTab: true,
                          })
                        }
                        class="style-7 slim rounded primary-container on-primary-container-text anim-ripple"
                      >
                        <Microscope class="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{tr('Open in Analyze', 'Abrir en Analizar')}</span>
                      </button>
                    </div>
                  </div>

                  <div class="grid grid-cols-1 items-start gap-4 md:grid-cols-12">
                    <div class="flex flex-col items-center gap-2 md:col-span-5">
                      <ChessboardSolid
                        fen={boardFen()}
                        orientation={boardOrientation()}
                        lastMove={boardLastMove()}
                        onMove={handleBoardMove}
                        maxWidth={340}
                      />
                      <div class="flex w-full max-w-[340px] flex-wrap items-center justify-between gap-1.5">
                        <div class="flex items-center gap-1">
                          <button
                            type="button"
                            disabled={!boardModified()}
                            onClick={resetChapterBoard}
                            class="dc-tool-btn dc-tool-btn--compact dc-tool-btn--tonal disabled:opacity-40 disabled:cursor-default"
                            title={tr('Reset to chapter position', 'Restablecer posición del capítulo')}
                          >
                            <RotateCcw class="h-3.5 w-3.5" aria-hidden="true" />
                            <span>{tr('Reset', 'Reiniciar')}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setBoardOrientation((o) => (o === 'white' ? 'black' : 'white'))}
                            class="dc-tool-btn dc-tool-btn--compact dc-tool-btn--tonal"
                            aria-label={tr('Flip board', 'Voltear tablero')}
                          >
                            <FlipVertical2 class="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>

                        <Show when={boardModified()}>
                          <DuAsyncButton
                            compact
                            label={tr('Set position', 'Fijar posición')}
                            loadingLabel={tr('Saving…', 'Guardando…')}
                            successLabel={tr('Saved', 'Fijada')}
                            icon={() => <Check class="h-3.5 w-3.5" aria-hidden="true" />}
                            onAction={() => saveChapterBoardPosition(ch().id)}
                            class="dc-tool-btn dc-tool-btn--compact dc-tool-btn--tonal"
                          />
                        </Show>
                      </div>
                    </div>

                    <div class="space-y-3 md:col-span-7">
                      <textarea
                        rows={8}
                        aria-label={tr('Chapter notes', 'Notas del capítulo')}
                        value={chapNotes()}
                        onInput={(e) => setChapNotes(e.currentTarget.value)}
                        placeholder={tr(
                          'Write strategic plans, key ideas, or takeaways…',
                          'Anota planes estratégicos, ideas clave o conclusiones…'
                        )}
                        class="style-2 full-width resize-y"
                      />

                      <DuPrettyDetails
                        icon={() => <FileText class="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />}
                        summary={tr('Position FEN & PGN metadata', 'Metadatos FEN y PGN')}
                      >
                        <div class="space-y-2 pt-1.5 text-[11.5px]">
                          <div>
                            <span class="text-[var(--text-muted)] block mb-0.5">
                              {tr('Chapter FEN', 'FEN del capítulo')}
                            </span>
                            <code class="block break-all rounded-[7px] bg-[var(--bg-elevated)] px-2.5 py-1.5 text-[var(--text-primary)]">
                              {ch().initialFen || START_FEN}
                            </code>
                          </div>
                          <Show when={boardModified()}>
                            <div>
                              <span class="text-[var(--text-muted)] block mb-0.5">
                                {tr('Current board FEN', 'FEN actual del tablero')}
                              </span>
                              <code class="block break-all rounded-[7px] bg-[var(--bg-elevated)] px-2.5 py-1.5 text-[var(--text-secondary)]">
                                {boardFen()}
                              </code>
                            </div>
                          </Show>
                          <Show when={effectivePgn()}>
                            <div>
                              <span class="text-[var(--text-muted)] block mb-0.5">PGN</span>
                              <code class="block break-words rounded-[7px] bg-[var(--bg-elevated)] px-2.5 py-1.5 text-[var(--text-secondary)]">
                                {effectivePgn()}
                              </code>
                            </div>
                          </Show>
                        </div>
                      </DuPrettyDetails>

                      <div class="flex flex-wrap items-center gap-2">
                        <DuAsyncButton
                          compact
                          label={tr('Save Notes', 'Guardar notas')}
                          loadingLabel={tr('Saving…', 'Guardando…')}
                          successLabel={tr('Saved', 'Guardado')}
                          icon={() => <Save class="h-3.5 w-3.5" aria-hidden="true" />}
                          onAction={() => saveNotes(ch().id)}
                          class="style-7 slim rounded surface-container anim-ripple"
                        />
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </Show>
          </DuSkeletonReveal>
        </Show>
      </section>
    </div>
  );
}
