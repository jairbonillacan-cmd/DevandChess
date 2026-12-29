import { Match, onCleanup, onMount, Switch } from 'solid-js';
import { AppShell } from './components/layout/AppShell';
import { AnalysisModule } from './modules/analysis/AnalysisModule';
import { BooksModule } from './modules/books/BooksModule';
import { CalculationModule } from './modules/calculation/CalculationModule';
import { DashboardModule } from './modules/dashboard/DashboardModule';
import { DatabaseModule } from './modules/database/DatabaseModule';
import { EndgamesModule } from './modules/endgames/EndgamesModule';
import { OpeningsModule } from './modules/openings/OpeningsModule';
import { PlayModule } from './modules/play/PlayModule';
import { SettingsModule } from './modules/settings/SettingsModule';
import { StudiesModule } from './modules/studies/StudiesModule';
import { TacticsModule } from './modules/tactics/TacticsModule';
import { activeModule, initDevandRuntime, loadBloodStatus, loadProfile } from './store/appStore';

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
        <Match when={activeModule() === 'dashboard'}>
          <DashboardModule />
        </Match>
        <Match when={activeModule() === 'analysis'}>
          <AnalysisModule />
        </Match>
        <Match when={activeModule() === 'tactics'}>
          <TacticsModule />
        </Match>
        <Match when={activeModule() === 'openings'}>
          <OpeningsModule />
        </Match>
        <Match when={activeModule() === 'endgames'}>
          <EndgamesModule />
        </Match>
        <Match when={activeModule() === 'play'}>
          <PlayModule />
        </Match>
        <Match when={activeModule() === 'calculation'}>
          <CalculationModule />
        </Match>
        <Match when={activeModule() === 'books'}>
          <BooksModule />
        </Match>
        <Match when={activeModule() === 'database'}>
          <DatabaseModule />
        </Match>
        <Match when={activeModule() === 'studies'}>
          <StudiesModule />
        </Match>
        <Match when={activeModule() === 'settings'}>
          <SettingsModule />
        </Match>
      </Switch>
    </AppShell>
  );
}
