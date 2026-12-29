import { BookOpen, Database, Library, Radio } from 'lucide-solid';
import { Match, Switch } from 'solid-js';
import { LiveBroadcastsSection } from '../../components/broadcasts/LiveBroadcastsSection';
import { DuPrettyTabs } from '../../components/devand/DevandPrimitives';
import { t, tr } from '../../lib/i18n';
import { libraryTab, setLibraryTab } from '../../store/appStore';
import { BooksModule } from '../books/BooksModule';
import { DatabaseModule } from '../database/DatabaseModule';
import { StudiesModule } from '../studies/StudiesModule';

export function LibraryHubModule() {
  return (
    <div class="space-y-5">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <DuPrettyTabs
          size="sm"
          ariaLabel={tr('Library sections', 'Secciones de biblioteca')}
          value={libraryTab()}
          onChange={setLibraryTab}
          options={[
            { id: 'games', label: t('library.games'), icon: () => <Database class="h-3.5 w-3.5" /> },
            { id: 'broadcasts', label: t('library.broadcasts'), icon: () => <Radio class="h-3.5 w-3.5" /> },
            { id: 'studies', label: t('library.studies'), icon: () => <Library class="h-3.5 w-3.5" /> },
            { id: 'books', label: t('library.books'), icon: () => <BookOpen class="h-3.5 w-3.5" /> },
          ]}
        />
      </div>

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
    </div>
  );
}
