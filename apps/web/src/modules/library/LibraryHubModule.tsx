import { BookOpen, Database, Library, Radio } from 'lucide-solid';
import { lazy, Match, Suspense, Switch } from 'solid-js';
import { DuPrettyTabs } from '../../components/devand/DevandPrimitives';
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

function LibraryLoadingFallback() {
  return (
    <div
      role="status"
      class="space-y-3"
      aria-busy="true"
      aria-label={tr('Loading library section…', 'Cargando sección de biblioteca…')}
    >
      <div class="surface-container-low rounded-[14px] border border-[var(--border-hairline)] h-12 opacity-60" />
      <div class="surface-container-low rounded-[14px] border border-[var(--border-hairline)] h-72 opacity-50" />
    </div>
  );
}

export function LibraryHubModule() {
  const handleIntent = (e: Event) => {
    const tabEl = (e.target as HTMLElement | null)?.closest<HTMLElement>('[data-value]');
    if (tabEl) preloadLibraryTab(tabEl.dataset.value);
  };

  return (
    <div class="space-y-3.5">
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
          options={[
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
          ]}
        />
      </div>

      <Suspense fallback={<LibraryLoadingFallback />}>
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
  );
}
