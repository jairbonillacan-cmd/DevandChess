import { Match, onCleanup, onMount, Switch } from 'solid-js';
import { AppShell } from './components/layout/AppShell';
import { AnalysisModule } from './modules/analysis/AnalysisModule';
import { DashboardModule } from './modules/dashboard/DashboardModule';
import { LibraryHubModule } from './modules/library/LibraryHubModule';
import { PlayModule } from './modules/play/PlayModule';
import { SettingsModule } from './modules/settings/SettingsModule';
import { TrainHubModule } from './modules/train/TrainHubModule';
import { activeDestination, initDevandRuntime, loadBloodStatus, loadProfile } from './store/appStore';

export function App() {
  onMount(() => {
    const stopDevand = initDevandRuntime();
    onCleanup(stopDevand);
    void loadProfile();
    void loadBloodStatus();
  });

  return (
    <AppShell>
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
    </AppShell>
  );
}
