import { Compass, Crown, Eye, Target } from 'lucide-solid';
import { Match, Switch } from 'solid-js';
import { DuPrettyTabs } from '../../components/devand/DevandPrimitives';
import { t, tr } from '../../lib/i18n';
import { setTrainTab, trainTab } from '../../store/appStore';
import { CalculationModule } from '../calculation/CalculationModule';
import { EndgamesModule } from '../endgames/EndgamesModule';
import { OpeningsModule } from '../openings/OpeningsModule';
import { TacticsModule } from '../tactics/TacticsModule';

export function TrainHubModule() {
  return (
    <div class="space-y-5">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <DuPrettyTabs
          size="sm"
          ariaLabel={tr('Training areas', 'Áreas de entrenamiento')}
          value={trainTab()}
          onChange={setTrainTab}
          options={[
            { id: 'puzzles', label: t('train.puzzles'), icon: () => <Target class="h-3.5 w-3.5" /> },
            { id: 'openings', label: t('train.openings'), icon: () => <Compass class="h-3.5 w-3.5" /> },
            { id: 'endgames', label: t('train.endgames'), icon: () => <Crown class="h-3.5 w-3.5" /> },
            { id: 'vision', label: t('train.vision'), icon: () => <Eye class="h-3.5 w-3.5" /> },
          ]}
        />
      </div>

      <Switch fallback={<TacticsModule />}>
        <Match when={trainTab() === 'puzzles'}>
          <TacticsModule />
        </Match>
        <Match when={trainTab() === 'openings'}>
          <OpeningsModule />
        </Match>
        <Match when={trainTab() === 'endgames'}>
          <EndgamesModule />
        </Match>
        <Match when={trainTab() === 'vision'}>
          <CalculationModule />
        </Match>
      </Switch>
    </div>
  );
}
