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
        <div class="rounded-[14px] bg-[var(--bg-surface)] ring-1 ring-inset ring-[var(--border-subtle)] p-4 space-y-3">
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
                    aria-pressed={isSelected() ? 'true' : 'false'}
                    class={`block w-full min-w-0 rounded-[9px] border-0 px-3 py-2 text-left transition-[background-color,box-shadow,transform] duration-150 active:scale-[0.98] cursor-pointer ${
                      isSelected()
                        ? 'bg-[var(--dc-active-soft)] ring-1 ring-inset ring-[var(--dc-active-border)]'
                        : 'bg-transparent hover:bg-[var(--bg-hover)]'
                    }`}
                    style={
                      idx() > 5
                        ? {
                            'content-visibility': 'auto',
                            'contain-intrinsic-size': 'auto 54px',
                          }
                        : undefined
                    }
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
              class="flex-1 h-9 rounded-[9px] bg-[var(--bg-elevated)] px-3 text-[13px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] border-0 ring-1 ring-inset ring-transparent focus:ring-[var(--accent)] focus:outline-none"
            />
            <button
              type="button"
              onClick={() => void createStudy()}
              class="inline-flex h-9 w-9 items-center justify-center rounded-[9px] cursor-pointer transition-[filter,transform] duration-150 hover:brightness-105 active:scale-[0.96]"
              style={{
                background: 'color-mix(in oklab, var(--accent) 90%, var(--bg-surface))',
                color: 'var(--md-sys-color-on-primary)',
              }}
              aria-label={tr('Create study', 'Crear estudio')}
            >
              <Plus class="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>

      <div class="rounded-[14px] bg-[var(--bg-surface)] ring-1 ring-inset ring-[var(--border-subtle)] p-4 space-y-3.5 lg:col-span-8">
        <div class="flex flex-wrap items-center justify-between gap-2.5">
          <div class="flex flex-wrap items-center gap-1.5">
            <For each={chapters()}>
              {(ch) => {
                const isSelected = () => activeChapter()?.id === ch.id;
                return (
                  <button
                    type="button"
                    onClick={() => {
                      setActiveChapter(ch);
                      setChapNotes(ch.notes);
                    }}
                    class={`h-8 rounded-[8px] px-3 text-[12.5px] font-medium cursor-pointer transition-[background-color,color,box-shadow,transform] duration-150 active:scale-[0.97] ${
                      isSelected()
                        ? 'bg-[var(--dc-active-bg)] text-[var(--text-primary)] ring-1 ring-inset ring-[var(--dc-active-border)]'
                        : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                    }`}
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
                class="h-8 rounded-[8px] bg-[var(--bg-elevated)] px-2.5 text-[12.5px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] border-0 ring-1 ring-inset ring-transparent focus:ring-[var(--accent)] focus:outline-none"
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
                class="inline-flex h-8 items-center rounded-[8px] px-3 text-[12px] font-semibold cursor-pointer transition-[filter,transform] duration-150 hover:brightness-105 active:scale-[0.97]"
                style={{
                  background: 'color-mix(in oklab, var(--accent) 90%, var(--bg-surface))',
                  color: 'var(--md-sys-color-on-primary)',
                }}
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
                  class="inline-flex h-8 items-center gap-1.5 rounded-[8px] px-3 text-[12px] font-semibold cursor-pointer transition-[filter,transform] duration-150 hover:brightness-105 active:scale-[0.97]"
                  style={{
                    background: 'color-mix(in oklab, var(--accent) 90%, var(--bg-surface))',
                    color: 'var(--md-sys-color-on-primary)',
                  }}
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
                class="w-full rounded-[10px] bg-[var(--bg-elevated)] p-3 text-[13px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] border-0 ring-1 ring-inset ring-transparent focus:ring-[var(--accent)] focus:outline-none resize-y"
              />
              <button
                type="button"
                onClick={async () => {
                  await api.patch(`/api/studies/chapters/${ch().id}`, { notes: chapNotes() });
                  showToast(tr('Chapter notes saved.', 'Notas guardadas.'), 'ok');
                  await loadStudyDetail(selectedStudyId());
                }}
                class="inline-flex h-8 items-center rounded-[8px] bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] px-3.5 text-[12.5px] font-medium text-[var(--text-primary)] transition-[background-color,transform] duration-150 active:scale-[0.97] cursor-pointer"
              >
                {tr('Save Notes', 'Guardar notas')}
              </button>
            </div>
          )}
        </Show>
      </div>
    </div>
  );
}
