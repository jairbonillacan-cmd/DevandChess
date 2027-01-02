import { AlertTriangle, Home, RotateCcw } from 'lucide-solid';
import {
  createEffect,
  ErrorBoundary,
  lazy,
  Match,
  onCleanup,
  onMount,
  Show,
  Suspense,
  Switch,
} from 'solid-js';
import { AppShell } from './components/layout/AppShell';
import { preloadPieceSet } from './lib/boardPrefs';
import { tr } from './lib/i18n';
import { loadDestination } from './lib/routeLoaders';
import {
  activeDestination,
  boardPrefs,
  initDevandRuntime,
  loadProfile,
  type NavDestination,
  setModule,
} from './store/appStore';

const DashboardModule = lazy(() => loadDestination('home'));
const AnalysisModule = lazy(() => loadDestination('analyze'));
const PlayModule = lazy(() => loadDestination('play'));
const TrainHubModule = lazy(() => loadDestination('train'));
const LibraryHubModule = lazy(() => loadDestination('library'));
const SettingsModule = lazy(() => loadDestination('customize'));

let bootLoaderDismissed = false;

/**
 * Dismisses the 0ms inline `#dc-boot-loader` overlay cleanly with zero artificial delay.
 * Applies `.is-leaving`, awaits `transitionend`/`transitioncancel` (with a 280ms safety
 * fallback timer), and removes the DOM node completely so zero overlay nodes remain.
 */
export function dismissBootLoader(): void {
  if (bootLoaderDismissed || typeof document === 'undefined') return;
  bootLoaderDismissed = true;

  const el = document.getElementById('dc-boot-loader');
  if (!el) return;

  let removed = false;
  let fallbackTimer: number | undefined;

  const finish = () => {
    if (removed) return;
    removed = true;
    if (fallbackTimer !== undefined) {
      window.clearTimeout(fallbackTimer);
      fallbackTimer = undefined;
    }
    el.removeEventListener('transitionend', onTransitionEnd);
    el.removeEventListener('transitioncancel', onTransitionEnd);
    el.remove();
  };

  const onTransitionEnd = (event: TransitionEvent) => {
    if (event.target !== el) return;
    if (event.propertyName === 'opacity' || event.propertyName === 'transform') {
      finish();
    }
  };

  el.addEventListener('transitionend', onTransitionEnd);
  el.addEventListener('transitioncancel', onTransitionEnd);
  el.setAttribute('aria-hidden', 'true');
  el.classList.add('is-leaving');

  const hasTransition = typeof el.getAnimations === 'function' ? el.getAnimations().length > 0 : true;
  fallbackTimer = window.setTimeout(finish, hasTransition ? 280 : 120);
}

function formatErrorDetail(err: unknown): string {
  if (err instanceof Error && err.message.trim()) {
    return err.message.trim().slice(0, 220);
  }
  if (typeof err === 'string' && err.trim()) {
    return err.trim().slice(0, 220);
  }
  return tr('Unexpected runtime error', 'Error inesperado de ejecución');
}

function RouteLoadingFallback() {
  return (
    <div class="flex min-h-[360px] w-full flex-col py-1">
      <div class="h-[2px] w-full overflow-hidden rounded-full bg-[var(--border-hairline)]" aria-hidden="true">
        <div class="dc-route-bar" />
      </div>
      <div class="flex flex-1 items-center justify-center py-12">
        <div role="status" aria-live="polite" aria-busy="true" class="du-chess-loader du-chess-loader--lg">
          <div class="du-chess-loader__grid" aria-hidden="true">
            <span class="du-chess-loader__sq du-chess-loader__sq--a du-chess-loader__d0" />
            <span class="du-chess-loader__sq du-chess-loader__sq--b du-chess-loader__d1" />
            <span class="du-chess-loader__sq du-chess-loader__sq--a du-chess-loader__d2" />
            <span class="du-chess-loader__sq du-chess-loader__sq--b du-chess-loader__d1" />
            <span class="du-chess-loader__sq du-chess-loader__sq--a du-chess-loader__d2" />
            <span class="du-chess-loader__sq du-chess-loader__sq--b du-chess-loader__d3" />
            <span class="du-chess-loader__sq du-chess-loader__sq--a du-chess-loader__d2" />
            <span class="du-chess-loader__sq du-chess-loader__sq--b du-chess-loader__d3" />
            <span class="du-chess-loader__sq du-chess-loader__sq--a du-chess-loader__d4" />
          </div>
          <span class="du-chess-loader__label">{tr('Loading studio…', 'Cargando estudio…')}</span>
        </div>
      </div>
    </div>
  );
}

interface RouteErrorFallbackProps {
  error: unknown;
  reset: () => void;
  failedDestination: NavDestination;
}

function RouteErrorFallback(props: RouteErrorFallbackProps) {
  // Auto-recover if the user navigates to another destination via the sidebar
  createEffect(() => {
    if (activeDestination() !== props.failedDestination) {
      props.reset();
    }
  });

  return (
    <div class="mx-auto max-w-lg py-10" role="alert">
      <div class="content-box surface-container-low gap-4" style={{ padding: '20px' }}>
        <div class="flex items-start gap-3">
          <span
            class="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl"
            style={{
              background: 'color-mix(in oklab, var(--md-sys-color-error) 14%, transparent)',
              color: 'var(--md-sys-color-error)',
            }}
            aria-hidden="true"
          >
            <AlertTriangle class="h-4 w-4" />
          </span>
          <div class="min-w-0 space-y-1">
            <h2 class="title-medium on-surface-text" style={{ margin: 0 }}>
              {tr('Could not render this view', 'No se pudo cargar esta vista')}
            </h2>
            <p class="body-small on-surface-variant-text" style={{ margin: 0 }}>
              {tr(
                'A module failed to load or encountered an unexpected error. Your saved data is safe.',
                'Un módulo falló al cargar o encontró un error inesperado. Tus datos guardados están a salvo.'
              )}
            </p>
          </div>
        </div>

        <pre
          class="overflow-x-auto rounded-lg px-3 py-2 text-[11.5px] on-surface-variant-text"
          style={{
            margin: 0,
            background: 'var(--bg-elevated)',
            'box-shadow': '0 0 0 1px var(--border-subtle) inset',
          }}
        >
          {formatErrorDetail(props.error)}
        </pre>

        <div class="flex flex-wrap items-center gap-2">
          <button
            type="button"
            class="style-7 primary-container on-primary-container-text rounded slim inline-flex items-center gap-1.5"
            onClick={() => props.reset()}
          >
            <RotateCcw class="h-3.5 w-3.5" aria-hidden="true" />
            <span>{tr('Try again', 'Reintentar')}</span>
          </button>

          <button
            type="button"
            class="dc-tool-btn dc-tool-btn--tonal"
            onClick={() => window.location.reload()}
          >
            <span>{tr('Reload app', 'Recargar app')}</span>
          </button>

          <Show when={props.failedDestination !== 'home'}>
            <button
              type="button"
              class="dc-tool-btn"
              onClick={() => {
                setModule('home');
                props.reset();
              }}
            >
              <Home class="h-3.5 w-3.5" aria-hidden="true" />
              <span>{tr('Back to Home', 'Volver a Inicio')}</span>
            </button>
          </Show>
        </div>
      </div>
    </div>
  );
}

interface ShellErrorFallbackProps {
  error: unknown;
}

function ShellErrorFallback(props: ShellErrorFallbackProps) {
  onMount(() => {
    dismissBootLoader();
  });

  return (
    <div
      class="flex min-h-dvh w-full items-center justify-center p-6"
      role="alert"
      style={{ background: 'var(--md-sys-color-background)', color: 'var(--md-sys-color-on-background)' }}
    >
      <div class="content-box surface-container-low w-full max-w-md gap-4" style={{ padding: '22px' }}>
        <div class="flex items-center gap-2.5">
          <AlertTriangle class="h-5 w-5 shrink-0" style={{ color: 'var(--md-sys-color-error)' }} />
          <h1 class="title-medium on-surface-text" style={{ margin: 0 }}>
            {tr('DevandChess hit a snag', 'DevandChess encontró un problema')}
          </h1>
        </div>
        <p class="body-small on-surface-variant-text" style={{ margin: 0 }}>
          {formatErrorDetail(props.error)}
        </p>
        <div>
          <button
            type="button"
            class="style-7 primary-container on-primary-container-text rounded slim inline-flex items-center gap-1.5"
            onClick={() => window.location.reload()}
          >
            <RotateCcw class="h-3.5 w-3.5" aria-hidden="true" />
            <span>{tr('Reload DevandChess', 'Recargar DevandChess')}</span>
          </button>
        </div>
      </div>
    </div>
  );
}

/** Isolated route outlet so destination changes never re-execute root App() or AppShell(). */
function ActiveRouteOutlet() {
  return (
    <ErrorBoundary
      fallback={(err, reset) => (
        <RouteErrorFallback error={err} reset={reset} failedDestination={activeDestination()} />
      )}
    >
      <Suspense fallback={<RouteLoadingFallback />}>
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
    </ErrorBoundary>
  );
}

export function App() {
  onMount(() => {
    const stopDevand = initDevandRuntime();
    const bootRafId = window.requestAnimationFrame(() => {
      dismissBootLoader();
    });
    onCleanup(() => {
      window.cancelAnimationFrame(bootRafId);
      stopDevand();
    });
    void preloadPieceSet(boardPrefs().pieceSet);
    void loadProfile();
  });

  return (
    <ErrorBoundary fallback={(err) => <ShellErrorFallback error={err} />}>
      <AppShell>
        <ActiveRouteOutlet />
      </AppShell>
    </ErrorBoundary>
  );
}
