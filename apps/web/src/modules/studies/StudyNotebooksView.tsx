import type { StudyChapter, StudyRecord } from '@escaque/shared';
import { Microscope, Plus, Trash2 } from 'lucide-solid';
import { createEffect, createSignal, For, onCleanup, onMount, Show } from 'solid-js';
import { DuHoldConfirmButton } from '../../components/devand/DevandPrimitives';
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
    }
  };

  const loadStudyDetail = async (id: string) => {
    if (!id) return;
    studyDetailAbort?.abort();
    const ac = new AbortController();
    studyDetailAbort = ac;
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

  const createStudy = async () => {
    if (!newStudyTitle().trim()) return;
    const res = await api.post<{ id: string }>('/api/studies', {
      title: newStudyTitle().trim(),
    });
    setNewStudyTitle('');
    await loadStudies();
    setSelectedStudyId(res.id);
  };

  return (
    <div class="grid grid-cols-1 items-start gap-4 lg:grid-cols-12">
      <div class="lg:col-span-4">
        <section class="content-box surface-container-low" style={{ padding: '16px', gap: '12px' }}>
          <div class="text-[13px] font-semibold text-[var(--text-primary)]">
            {tr('Study notebooks', 'Cuadernos de estudio')}
          </div>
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
                    class="dc-row-card block w-full min-w-0 text-left cursor-pointer"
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
                    <div class="truncate text-[13px] font-medium text-[var(--text-primary)]">{s.title}</div>
                    <div class="text-[11.5px] text-[var(--text-muted)] tabular-nums">
                      {s.chapterCount ?? 0} {tr('chapters', 'capítulos')}
                    </div>
                  </button>
                );
              }}
            </For>
          </div>

          <Show when={selectedStudyId()}>
            <DuHoldConfirmButton
              label={tr('Hold to delete study', 'Mantén para borrar estudio')}
              confirmedLabel={tr('Study deleted', 'Estudio eliminado')}
              icon={() => <Trash2 class="h-3.5 w-3.5" aria-hidden="true" />}
              onConfirm={() => {
                const id = selectedStudyId();
                if (!id) return;
                void api.delete(`/api/studies/${id}`).then(async () => {
                  setSelectedStudyId('');
                  await loadStudies();
                  showToast(tr('Study deleted.', 'Estudio eliminado.'), 'info');
                });
              }}
              class="w-full justify-center py-2 text-xs"
            />
          </Show>

          <div class="flex items-center gap-2 pt-1">
            <input
              type="text"
              autocomplete="off"
              aria-label={tr('New study title', 'Título del nuevo estudio')}
              value={newStudyTitle()}
              onInput={(e) => setNewStudyTitle(e.currentTarget.value)}
              onKeyDown={(e) => e.key === 'Enter' && void createStudy()}
              placeholder={tr('New study…', 'Nuevo estudio…')}
              class="style-2 flex-1"
            />
            <button
              type="button"
              onClick={() => void createStudy()}
              class="style-7 slim rounded primary-container on-primary-container-text shrink-0"
              style={{ 'min-inline-size': '34px', padding: '0 9px' }}
              aria-label={tr('Create study', 'Crear estudio')}
            >
              <Plus class="h-4 w-4" aria-hidden="true" />
            </button>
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
            <div class="flex items-center gap-2">
              <input
                type="text"
                autocomplete="off"
                aria-label={tr('New chapter title', 'Título del nuevo capítulo')}
                value={newChapTitle()}
                onInput={(e) => setNewChapTitle(e.currentTarget.value)}
                placeholder={tr('Chapter title…', 'Título del capítulo…')}
                class="style-2"
                style={{ 'min-block-size': '30px', padding: '4px 10px' }}
              />
              <button
                type="button"
                onClick={async () => {
                  if (!newChapTitle().trim()) return;
                  await api.post(`/api/studies/${selectedStudyId()}/chapters`, {
                    title: newChapTitle().trim(),
                    initialFen: START_FEN,
                  });
                  setNewChapTitle('');
                  await loadStudyDetail(selectedStudyId());
                }}
                class="style-7 slim rounded primary-container on-primary-container-text"
              >
                {tr('Add', 'Añadir')}
              </button>
            </div>
          </Show>
        </div>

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
                <h4 class="text-[14px] font-semibold text-[var(--text-primary)] m-0">{ch().title}</h4>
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
                  class="style-7 slim rounded primary-container on-primary-container-text"
                >
                  <Microscope class="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{tr('Open in Analyze', 'Abrir en Analizar')}</span>
                </button>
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
              <button
                type="button"
                onClick={async () => {
                  await api.patch(`/api/studies/chapters/${ch().id}`, { notes: chapNotes() });
                  showToast(tr('Chapter notes saved.', 'Notas guardadas.'), 'ok');
                  await loadStudyDetail(selectedStudyId());
                }}
                class="dc-tool-btn dc-tool-btn--tonal"
              >
                {tr('Save Notes', 'Guardar notas')}
              </button>
            </div>
          )}
        </Show>
      </section>
    </div>
  );
}
