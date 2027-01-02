import { BookOpen, Database, Library, Radio } from 'lucide-solid';
import { createMemo, lazy, Match, Suspense, Switch } from 'solid-js';
import {
  DuPrettyTabs,
  DuSkeletonReveal,
  type PrettyTabOption,
} from '../../components/devand/DevandPrimitives';
import { t, tr } from '../../lib/i18n';
import { type LibrarySubTab, libraryTab, setLibraryTab } from '../../store/appStore';

const DatabaseModule = lazy(() =>
  import('../database/DatabaseModule').then((m) => ({ default: m.DatabaseModule }))
);
const LiveBroadcastsSection = lazy(() =>
  import('../../components/broadcasts/LiveBroadcastsSection').then((m) => ({
    default: m.LiveBroadcastsSection,
  }))
);
const StudiesModule = lazy(() =>
  import('../studies/StudiesModule').then((m) => ({ default: m.StudiesModule }))
);
// Strictly on-click lazy boundary so pdfjs-dist + worker never fetch during initial load or hover pass-over.
const BooksModule = lazy(() => import('../books/BooksModule').then((m) => ({ default: m.BooksModule })));

function preloadLibraryTab(tabId: string | undefined): void {
  switch (tabId as LibrarySubTab | undefined) {
    case 'games':
      void DatabaseModule.preload();
      break;
    case 'broadcasts':
      void LiveBroadcastsSection.preload();
      break;
    case 'studies':
      void StudiesModule.preload();
      break;
    // 'books' intentionally excluded from hover preload so pdfjs-dist loads strictly on click.
  }
}

function LibraryLoadingFallback(props: { activeTab: LibrarySubTab }) {
  return (
    <div class="space-y-3">
      <Switch
        fallback={
          <>
            <DuSkeletonReveal
              variant="card"
              rows={3}
              ariaLabel={tr('Loading library section…', 'Cargando sección de biblioteca…')}
            />
            <DuSkeletonReveal variant="list" rows={4} />
          </>
        }
      >
        <Match when={props.activeTab === 'games'}>
          <DuSkeletonReveal
            variant="bar"
            height="32px"
            ariaLabel={tr('Loading games database…', 'Cargando base de partidas…')}
          />
          <DuSkeletonReveal variant="bar" height="36px" />
          <DuSkeletonReveal variant="list" rows={6} />
        </Match>
      </Switch>
    </div>
  );
}

export function LibraryHubModule() {
  const tabOptions = createMemo<readonly PrettyTabOption<LibrarySubTab>[]>(() => [
    {
      id: 'games',
      label: t('library.games'),
      icon: () => <Database class="h-3.5 w-3.5" aria-hidden="true" />,
    },
    {
      id: 'broadcasts',
      label: t('library.broadcasts'),
      icon: () => <Radio class="h-3.5 w-3.5" aria-hidden="true" />,
    },
    {
      id: 'studies',
      label: t('library.studies'),
      icon: () => <Library class="h-3.5 w-3.5" aria-hidden="true" />,
    },
    {
      id: 'books',
      label: t('library.books'),
      icon: () => <BookOpen class="h-3.5 w-3.5" aria-hidden="true" />,
    },
  ]);

  const activeLabel = createMemo(
    () => tabOptions().find((opt) => opt.id === libraryTab())?.label ?? t('library.games')
  );

  const handleIntent = (e: Event) => {
    const tabEl = (e.target as HTMLElement | null)?.closest<HTMLElement>('[data-value]');
    if (tabEl) preloadLibraryTab(tabEl.dataset.value);
  };

  return (
    <div class="space-y-3">
      <div
        class="flex flex-wrap items-center justify-between gap-2.5"
        onPointerOver={handleIntent}
        onFocusIn={handleIntent}
      >
        <DuPrettyTabs
          size="sm"
          ariaLabel={tr('Library sections', 'Secciones de biblioteca')}
          value={libraryTab()}
          onChange={setLibraryTab}
          options={tabOptions()}
        />
      </div>

      <div role="tabpanel" aria-label={activeLabel()}>
        <Suspense fallback={<LibraryLoadingFallback activeTab={libraryTab()} />}>
          <Switch fallback={<DatabaseModule />}>
            <Match when={libraryTab() === 'games'}>
              <DatabaseModule />
            </Match>
            <Match when={libraryTab() === 'broadcasts'}>
              <LiveBroadcastsSection />
            </Match>
            <Match when={libraryTab() === 'studies'}>
              <StudiesModule />
            </Match>
            <Match when={libraryTab() === 'books'}>
              <BooksModule />
            </Match>
          </Switch>
        </Suspense>
      </div>
    </div>
  );
}
