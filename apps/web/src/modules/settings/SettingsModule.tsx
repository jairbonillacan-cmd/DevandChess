import { Cpu, Grid2x2, Palette } from 'lucide-solid';
import { createMemo, lazy, Show, Suspense } from 'solid-js';
import { BoardStudio } from '../../components/board/BoardStudio';
import { DuPrettyTabs, DuSkeletonReveal } from '../../components/devand/DevandPrimitives';
import { t, tr } from '../../lib/i18n';
import { customizeTab, setCustomizeTab } from '../../store/appStore';

const loadThemeStudio = () => import('../../components/devand/DuThemeStudio');
const loadEnginesPanel = () => import('./EnginesAdvancedPanel');

const LazyDuThemeStudio = lazy(() => loadThemeStudio().then((m) => ({ default: m.DuThemeStudio })));
const LazyEnginesAdvancedPanel = lazy(() =>
  loadEnginesPanel().then((m) => ({ default: m.EnginesAdvancedPanel }))
);

let prefetchedTabs = false;
function prefetchCustomizePanels(): void {
  if (prefetchedTabs) return;
  prefetchedTabs = true;
  void loadThemeStudio();
  void loadEnginesPanel();
}

export function SettingsModule() {
  const activeHint = createMemo(() => {
    const tab = customizeTab();
    if (tab === 'board') return tr('20 piece sets · 28 board themes', '20 estilos de piezas · 28 tableros');
    if (tab === 'appearance') return tr('19 palettes · 7 layouts', '19 paletas · 7 navegaciones');
    return 'Stockfish 19 · Lc0 GPU · Maia-3';
  });

  return (
    <div class="space-y-3.5">
      <div
        class="flex flex-wrap items-center justify-between gap-2.5"
        onPointerEnter={prefetchCustomizePanels}
        onFocusIn={prefetchCustomizePanels}
      >
        <DuPrettyTabs
          size="sm"
          ariaLabel={tr('Customize and settings sections', 'Secciones de personalización y ajustes')}
          value={customizeTab()}
          onChange={setCustomizeTab}
          options={[
            {
              id: 'board',
              label: t('customize.board'),
              icon: () => <Grid2x2 class="hidden h-3.5 w-3.5 sm:inline-block" aria-hidden="true" />,
            },
            {
              id: 'appearance',
              label: tr('Theme', 'Tema'),
              icon: () => <Palette class="hidden h-3.5 w-3.5 sm:inline-block" aria-hidden="true" />,
            },
            {
              id: 'engines',
              label: tr('Engines', 'Motores'),
              icon: () => <Cpu class="hidden h-3.5 w-3.5 sm:inline-block" aria-hidden="true" />,
            },
          ]}
        />
        <span class="hidden text-[12px] text-[var(--text-muted)] tabular-nums sm:inline">{activeHint()}</span>
      </div>

      {/* TAB 1: BOARD & PIECES (Instant Look Presets + 20 Piece Sets / 28 Board Themes) */}
      <Show when={customizeTab() === 'board'}>
        <div class="dc-view-enter" role="tabpanel" aria-label={t('customize.board')}>
          <BoardStudio />
        </div>
      </Show>

      {/* TAB 2: APP THEME & LANGUAGE (Lazily split) */}
      <Show when={customizeTab() === 'appearance'}>
        <div class="dc-view-enter" role="tabpanel" aria-label={tr('Theme', 'Tema')}>
          <Suspense fallback={<DuSkeletonReveal variant="card" rows={5} />}>
            <LazyDuThemeStudio />
          </Suspense>
        </div>
      </Show>

      {/* TAB 3: ENGINES & ADVANCED (Lazily split — 3-row status card + collapsible drawers) */}
      <Show when={customizeTab() === 'engines'}>
        <div class="dc-view-enter" role="tabpanel" aria-label={tr('Engines', 'Motores')}>
          <Suspense fallback={<DuSkeletonReveal variant="list" rows={4} />}>
            <LazyEnginesAdvancedPanel />
          </Suspense>
        </div>
      </Show>
    </div>
  );
}
