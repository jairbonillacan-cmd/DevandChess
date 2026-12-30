import { lazy, Match, onCleanup, onMount, Suspense, Switch } from 'solid-js';
import { AppShell } from './components/layout/AppShell';
import { preloadPieceSet } from './lib/boardPrefs';
import { tr } from './lib/i18n';
import { loadDestination } from './lib/routeLoaders';
import { activeDestination, boardPrefs, initDevandRuntime, loadProfile } from './store/appStore';

const DashboardModule = lazy(() => loadDestination('home'));
const AnalysisModule = lazy(() => loadDestination('analyze'));
const PlayModule = lazy(() => loadDestination('play'));
const TrainHubModule = lazy(() => loadDestination('train'));
const LibraryHubModule = lazy(() => loadDestination('library'));
const SettingsModule = lazy(() => loadDestination('customize'));

function RouteShimmerFallback() {
  return (
    <div
      class="w-full py-1"
      role="status"
      aria-live="polite"
      aria-label={tr('Loading view…', 'Cargando vista…')}
    >
      <div class="h-[2px] w-full overflow-hidden rounded-full bg-[var(--border-hairline)]">
        <div class="h-full w-1/3 rounded-full bg-[var(--accent)] opacity-75 animate-pulse" />
      </div>
    </div>
  );
}

export function App() {
  onMount(() => {
    const stopDevand = initDevandRuntime();
    onCleanup(stopDevand);
    void preloadPieceSet(boardPrefs().pieceSet);
    void loadProfile();
  });

  return (
    <AppShell>
      <Suspense fallback={<RouteShimmerFallback />}>
        <Switch fallback={<DashboardModule />}>
          <Match when={activeDestination() === 'home'}>
            <DashboardModule />
          </Match>
          <Match when={activeDestination() === 'analyze'}>
            <AnalysisModule />
          </Match>
          <Match when={activeDestination() === 'play'}>
            <PlayModule />
          </Match>
          <Match when={activeDestination() === 'train'}>
            <TrainHubModule />
          </Match>
          <Match when={activeDestination() === 'library'}>
            <LibraryHubModule />
          </Match>
          <Match when={activeDestination() === 'customize'}>
            <SettingsModule />
          </Match>
        </Switch>
      </Suspense>
    </AppShell>
  );
}
