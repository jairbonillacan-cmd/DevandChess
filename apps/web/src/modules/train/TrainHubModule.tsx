import { Compass, Crown, Eye, Target } from 'lucide-solid';
import { lazy, Match, Suspense, Switch } from 'solid-js';
import { DuPrettyTabs } from '../../components/devand/DevandPrimitives';
import { t, tr } from '../../lib/i18n';
import { setTrainTab, type TrainSubTab, trainTab } from '../../store/appStore';

const TacticsModule = lazy(() =>
  import('../tactics/TacticsModule').then((m) => ({ default: m.TacticsModule }))
);
const OpeningsModule = lazy(() =>
  import('../openings/OpeningsModule').then((m) => ({ default: m.OpeningsModule }))
);
const EndgamesModule = lazy(() =>
  import('../endgames/EndgamesModule').then((m) => ({ default: m.EndgamesModule }))
);
const CalculationModule = lazy(() =>
  import('../calculation/CalculationModule').then((m) => ({ default: m.CalculationModule }))
);

function preloadTrainTab(tabId: string | undefined): void {
  switch (tabId as TrainSubTab | undefined) {
    case 'puzzles':
      void TacticsModule.preload();
      break;
    case 'openings':
      void OpeningsModule.preload();
      break;
    case 'endgames':
      void EndgamesModule.preload();
      break;
    case 'vision':
      void CalculationModule.preload();
      break;
  }
}

function TrainLoadingFallback() {
  return (
    <div
      role="status"
      class="grid grid-cols-1 gap-5 lg:grid-cols-12"
      aria-busy="true"
      aria-label={tr('Loading training workspace…', 'Cargando entrenamiento…')}
    >
      <div class="surface-container-low rounded-[14px] border border-[var(--border-hairline)] aspect-square w-full max-w-[540px] justify-self-center opacity-60 lg:col-span-7" />
      <div class="space-y-3 lg:col-span-5">
        <div class="surface-container-low rounded-[14px] border border-[var(--border-hairline)] h-52 opacity-60" />
        <div class="surface-container-low rounded-[14px] border border-[var(--border-hairline)] h-28 opacity-45" />
      </div>
    </div>
  );
}

export function TrainHubModule() {
  const handleIntent = (e: Event) => {
    const tabEl = (e.target as HTMLElement | null)?.closest<HTMLElement>('[data-value]');
    if (tabEl) preloadTrainTab(tabEl.dataset.value);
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
          ariaLabel={tr('Training areas', 'Áreas de entrenamiento')}
          value={trainTab()}
          onChange={setTrainTab}
          options={[
            {
              id: 'puzzles',
              label: t('train.puzzles'),
              icon: () => <Target class="h-3.5 w-3.5" aria-hidden="true" />,
            },
            {
              id: 'openings',
              label: t('train.openings'),
              icon: () => <Compass class="h-3.5 w-3.5" aria-hidden="true" />,
            },
            {
              id: 'endgames',
              label: t('train.endgames'),
              icon: () => <Crown class="h-3.5 w-3.5" aria-hidden="true" />,
            },
            {
              id: 'vision',
              label: t('train.vision'),
              icon: () => <Eye class="h-3.5 w-3.5" aria-hidden="true" />,
            },
          ]}
        />
      </div>

      <Suspense fallback={<TrainLoadingFallback />}>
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
      </Suspense>
    </div>
  );
}
