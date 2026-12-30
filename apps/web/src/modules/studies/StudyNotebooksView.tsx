import type { StudyChapter, StudyRecord } from '@escaque/shared';
import { Copy, FileText, Microscope, Plus, Save, Trash2 } from 'lucide-solid';
import { createEffect, createSignal, For, onCleanup, onMount, Show } from 'solid-js';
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
import { openInAnalysis, showToast } from '../../store/appStore';

const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

export interface StudyNotebooksViewProps {
  onCountChange?: (count: number) => void;
}

export function StudyNotebooksView(props: StudyNotebooksViewProps) {
  let disposed = false;
  let studiesAbort: AbortController | null = null;
  let studyDetailAbort: AbortController | null = null;
  let newStudyInputEl: HTMLInputElement | undefined;
  let newChapInputEl: HTMLInputElement | undefined;

  const [loadingStudies, setLoadingStudies] = createSignal(true);
  const [loadingChapters, setLoadingChapters] = createSignal(false);
  const [studies, setStudies] = createSignal<StudyRecord[]>([]);
  const [selectedStudyId, setSelectedStudyId] = createSignal('');
  const [chapters, setChapters] = createSignal<StudyChapter[]>([]);
  const [activeChapter, setActiveChapter] = createSignal<StudyChapter | null>(null);
  const [newStudyTitle, setNewStudyTitle] = createSignal('');
  const [newChapTitle, setNewChapTitle] = createSignal('');
  const [chapNotes, setChapNotes] = createSignal('');

  const loadStudies = async () => {
    studiesAbort?.abort();
    const ac = new AbortController();
    studiesAbort = ac;
    try {
      const res = await apiRequest<{ studies: StudyRecord[] }>('/api/studies', { signal: ac.signal });
      if (disposed || ac.signal.aborted) return;
      setStudies(res.studies);
      props.onCountChange?.(res.studies.length);
      if (!selectedStudyId() && res.studies[0]) {
        setSelectedStudyId(res.studies[0].id);
      }
    } catch (err) {
      if (!isAbortError(err)) {
        // ignore transient error
      }
    } finally {
      if (!disposed && !ac.signal.aborted) setLoadingStudies(false);
    }
  };

  const loadStudyDetail = async (id: string) => {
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
      if (res.chapters[0]) {
        setActiveChapter(res.chapters[0]);
        setChapNotes(res.chapters[0].notes);
      } else {
        setActiveChapter(null);
      }
    } catch (err) {
      if (!isAbortError(err)) {
        // ignore transient error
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
    if (id) void loadStudyDetail(id);
  });

  const createStudy = async (): Promise<boolean> => {
    if (!newStudyTitle().trim()) {
      triggerErrorShake(newStudyInputEl);
      newStudyInputEl?.focus();
      return false;
    }
    const res = await api.post<{ id: string }>('/api/studies', {
      title: newStudyTitle().trim(),
    });
    setNewStudyTitle('');
    await loadStudies();
    setSelectedStudyId(res.id);
    showToast(tr('Study notebook created.', 'Cuaderno de estudio creado.'), 'ok');
    return true;
  };

  const addChapter = async (): Promise<boolean> => {
    if (!selectedStudyId()) return false;
    if (!newChapTitle().trim()) {
      triggerErrorShake(newChapInputEl);
      newChapInputEl?.focus();
      return false;
    }
    await api.post(`/api/studies/${selectedStudyId()}/chapters`, {
      title: newChapTitle().trim(),
      initialFen: START_FEN,
    });
    setNewChapTitle('');
    await loadStudyDetail(selectedStudyId());
    showToast(tr('Chapter added.', 'Capítulo añadido.'), 'ok');
    return true;
  };

  const saveNotes = async (chapterId: string): Promise<boolean> => {
    await api.patch(`/api/studies/chapters/${chapterId}`, { notes: chapNotes() });
    showToast(tr('Chapter notes saved.', 'Notas guardadas.'), 'ok');
    await loadStudyDetail(selectedStudyId());
    return true;
  };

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

          <DuSkeletonReveal loading={loadingStudies()} variant="list" rows={4}>
            <div class="space-y-1">
              <For each={studies()}>
                {(s, idx) => {
                  const isSelected = () => s.id === selectedStudyId();
                  return (
                    <button
                      type="button"
                      onClick={() => setSelectedStudyId(s.id)}
                      data-active={isSelected() ? 'true' : 'false'}
                      aria-pressed={isSelected() ? 'true' : 'false'}
                      class="dc-row-card flex w-full min-w-0 items-center justify-between gap-2 text-left cursor-pointer"
                      style={{
                        padding: '8px 10px',
                        background: isSelected() ? undefined : 'transparent',
                        ...(idx() > 5
                          ? {
                              'content-visibility': 'auto',
                              'contain-intrinsic-size': 'auto 54px',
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
          </DuSkeletonReveal>

          <Show when={selectedStudyId()}>
            <DuHoldButton
              label={tr('Hold to delete study', 'Mantén para borrar estudio')}
              confirmedLabel={tr('Study deleted', 'Estudio eliminado')}
              icon={() => <Trash2 class="h-3.5 w-3.5" aria-hidden="true" />}
              onConfirm={() => {
                const id = selectedStudyId();
                if (!id) return;
                void api.delete(`/api/studies/${id}`).then(async () => {
                  setSelectedStudyId('');
                  setChapters([]);
                  setActiveChapter(null);
                  await loadStudies();
                  showToast(tr('Study deleted.', 'Estudio eliminado.'), 'info');
                });
              }}
              class="w-full justify-center py-2 text-xs"
            />
          </Show>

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
        </section>
      </div>

      <section
        class="content-box surface-container-low lg:col-span-8"
        style={{ padding: '16px', gap: '14px' }}
      >
        <div class="flex flex-wrap items-center justify-between gap-2.5">
          <div class="flex flex-wrap items-center gap-1.5">
            <For each={chapters()}>
              {(ch) => {
                const isSelected = () => activeChapter()?.id === ch.id;
                return (
                  <button
                    type="button"
                    aria-pressed={isSelected() ? 'true' : 'false'}
                    onClick={() => {
                      setActiveChapter(ch);
                      setChapNotes(ch.notes);
                    }}
                    class="dc-filter-pill"
                  >
                    {ch.chapterOrder}. {ch.title}
                  </button>
                );
              }}
            </For>
          </div>

          <Show when={selectedStudyId()}>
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
          </Show>
        </div>

        <DuSkeletonReveal loading={loadingStudies() || loadingChapters()} variant="lines" rows={5}>
          <Show
            when={activeChapter()}
            fallback={
              <p class="text-[12.5px] text-[var(--text-muted)] m-0">
                {tr(
                  'Add a chapter to start taking structured chess notes.',
                  'Añade un capítulo para comenzar tu cuaderno de estudio.'
                )}
              </p>
            }
          >
            {(ch) => (
              <div class="space-y-3">
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <div class="flex items-center gap-2 min-w-0">
                    <DuBadge tone="primary" size="xs" mono>
                      #{ch().chapterOrder}
                    </DuBadge>
                    <h4 class="text-[14px] font-semibold text-[var(--text-primary)] truncate m-0">
                      {ch().title}
                    </h4>
                  </div>
                  <div class="flex flex-wrap items-center gap-1.5">
                    <DuIconSwapButton
                      label="FEN"
                      swappedLabel={tr('Copied', 'Copiado')}
                      icon={() => <Copy class="h-3.5 w-3.5" aria-hidden="true" />}
                      class="dc-tool-btn dc-tool-btn--compact dc-tool-btn--tonal"
                      onClick={async () => {
                        try {
                          await navigator.clipboard?.writeText(ch().initialFen || START_FEN);
                          showToast(tr('FEN copied.', 'FEN copiada.'), 'ok');
                        } catch {
                          showToast(
                            tr('Could not access clipboard.', 'No se pudo acceder al portapapeles.'),
                            'info'
                          );
                        }
                      }}
                    />
                    <Show when={ch().pgn}>
                      <DuIconSwapButton
                        label="PGN"
                        swappedLabel={tr('Copied', 'Copiado')}
                        icon={() => <FileText class="h-3.5 w-3.5" aria-hidden="true" />}
                        class="dc-tool-btn dc-tool-btn--compact dc-tool-btn--tonal"
                        onClick={async () => {
                          try {
                            await navigator.clipboard?.writeText(ch().pgn || '');
                            showToast(tr('PGN copied.', 'PGN copiado.'), 'ok');
                          } catch {
                            showToast(
                              tr('Could not access clipboard.', 'No se pudo acceder al portapapeles.'),
                              'info'
                            );
                          }
                        }}
                      />
                    </Show>
                    <button
                      type="button"
                      onClick={() =>
                        openInAnalysis({
                          pgn: ch().pgn || undefined,
                          fen: ch().initialFen,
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

                <textarea
                  rows={7}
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
                  icon={() => <FileText class="h-3.5 w-3.5 text-[var(--accent)]" />}
                  summary={tr('Position FEN & PGN metadata', 'Metadatos FEN y PGN')}
                >
                  <div class="space-y-2 pt-1.5 text-[11.5px]">
                    <div>
                      <span class="text-[var(--text-muted)] block mb-0.5">FEN</span>
                      <code class="block break-all rounded-[7px] bg-[var(--bg-elevated)] px-2.5 py-1.5 text-[var(--text-primary)]">
                        {ch().initialFen || START_FEN}
                      </code>
                    </div>
                    <Show when={ch().pgn}>
                      <div>
                        <span class="text-[var(--text-muted)] block mb-0.5">PGN</span>
                        <code class="block break-words rounded-[7px] bg-[var(--bg-elevated)] px-2.5 py-1.5 text-[var(--text-secondary)]">
                          {ch().pgn}
                        </code>
                      </div>
                    </Show>
                  </div>
                </DuPrettyDetails>

                <div class="flex">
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
            )}
          </Show>
        </DuSkeletonReveal>
      </section>
    </div>
  );
}
