import { Cpu, Grid2x2, Palette } from 'lucide-solid';
import { lazy, Show, Suspense } from 'solid-js';
import { BoardStudio } from '../../components/board/BoardStudio';
import { DuPrettyTabs, DuSkeletonReveal } from '../../components/devand/DevandPrimitives';
import { t, tr } from '../../lib/i18n';
import { customizeTab, setCustomizeTab } from '../../store/appStore';

const LazyDuThemeStudio = lazy(() =>
  import('../../components/devand/DuThemeStudio').then((m) => ({ default: m.DuThemeStudio }))
);
const LazyEnginesAdvancedPanel = lazy(() =>
  import('./EnginesAdvancedPanel').then((m) => ({ default: m.EnginesAdvancedPanel }))
);

export function SettingsModule() {
  return (
    <div class="space-y-3.5">
      <div class="flex flex-wrap items-center justify-between gap-2.5">
        <DuPrettyTabs
          size="sm"
          ariaLabel={tr('Customize and settings sections', 'Secciones de personalización y ajustes')}
          value={customizeTab()}
          onChange={setCustomizeTab}
          options={[
            {
              id: 'board',
              label: t('customize.board'),
              icon: () => <Grid2x2 class="hidden h-3.5 w-3.5 sm:inline-block" />,
            },
            {
              id: 'appearance',
              label: tr('Theme', 'Tema'),
              icon: () => <Palette class="hidden h-3.5 w-3.5 sm:inline-block" />,
            },
            {
              id: 'engines',
              label: tr('Engines', 'Motores'),
              icon: () => <Cpu class="hidden h-3.5 w-3.5 sm:inline-block" />,
            },
          ]}
        />
      </div>

      {/* TAB 1: BOARD & PIECES (Instant Look Presets + 20 Piece Sets / 28 Board Themes) */}
      <Show when={customizeTab() === 'board'}>
        <div class="dc-view-enter">
          <BoardStudio />
        </div>
      </Show>

      {/* TAB 2: APP THEME & LANGUAGE (Lazily split) */}
      <Show when={customizeTab() === 'appearance'}>
        <div class="dc-view-enter">
          <Suspense fallback={<DuSkeletonReveal variant="card" rows={5} />}>
            <LazyDuThemeStudio />
          </Suspense>
        </div>
      </Show>

      {/* TAB 3: ENGINES & ADVANCED (Lazily split — 3-row status card + collapsible drawers) */}
      <Show when={customizeTab() === 'engines'}>
        <div class="dc-view-enter">
          <Suspense fallback={<DuSkeletonReveal variant="list" rows={4} />}>
            <LazyEnginesAdvancedPanel />
          </Suspense>
        </div>
      </Show>
    </div>
  );
}
