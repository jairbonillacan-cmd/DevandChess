import {
  type AppLanguage,
  type BoardPreferences,
  DEFAULT_BOARD_PREFERENCES,
  normalizeBoardPreferences,
  normalizeLanguage,
  type UiTheme,
  type UserProfile,
} from '@escaque/shared';
import {
  type ColorScheme,
  createToastHost,
  initTheme,
  NAV_STYLES,
  type NavStyleId,
  type ResolvedScheme,
  runViewTransition,
  type ThemeController,
  type ThemeId,
  type ToastHost,
  type ToastVariant,
} from 'devand-ui';
import { createSignal } from 'solid-js';
import { api } from '../lib/api';
import { type CuratedPreset, readStoredBoardPrefs, writeStoredBoardPrefs } from '../lib/boardPrefs';
import { applyDocumentLanguage, hasStoredLanguagePreference, lang, setLangLocal, tr } from '../lib/i18n';
import { prefetchDestination } from '../lib/routeLoaders';

/** Calm 6-destination top-level navigation. */
export type NavDestination = 'home' | 'analyze' | 'play' | 'train' | 'library' | 'customize';
export type TrainSubTab = 'puzzles' | 'openings' | 'endgames' | 'vision';
export type LibrarySubTab = 'games' | 'broadcasts' | 'studies' | 'books';
export type CustomizeSubTab = 'board' | 'appearance' | 'engines';

/** Backward-compatible module target union (maps cleanly onto the 6 destinations + sub-tabs). */
export type NavModule =
  | NavDestination
  | 'dashboard'
  | 'analysis'
  | 'tactics'
  | 'openings'
  | 'endgames'
  | 'calculation'
  | 'books'
  | 'database'
  | 'broadcasts'
  | 'studies'
  | 'settings';

export interface AnalysisTransfer {
  fen?: string;
  pgn?: string;
  gameId?: string;
  title?: string;
  autoReview?: boolean;
  newTab?: boolean;
}

export interface BloodStatusSummary {
  mode: 'blood-native' | 'ts-fallback';
  binaryPath?: string;
  version?: string;
  bloodVersion?: string;
  pingMs?: number;
  requestsServed?: number;
  commands?: string[];
}

const VALID_NAV_IDS = new Set<string>(NAV_STYLES.map((n) => n.id));
const THEME_STORAGE_KEY = 'escaque-devand-theme';
const NAV_STORAGE_KEY = 'escaque-devand-nav';
const MOTION_STORAGE_KEY = 'escaque-devand-motion-scale';

function readInitialNavStyle(): NavStyleId {
  try {
    const saved = localStorage.getItem(NAV_STORAGE_KEY);
    if (saved && VALID_NAV_IDS.has(saved)) return saved as NavStyleId;
  } catch {
    // ignore storage restriction
  }
  return 'style-4';
}

function readInitialMotionScale(): number {
  try {
    const raw = Number(localStorage.getItem(MOTION_STORAGE_KEY));
    if (Number.isFinite(raw) && raw > 0 && raw <= 4) return raw;
  } catch {
    // ignore
  }
  return 1;
}

const [activeDestination, setActiveDestinationSignal] = createSignal<NavDestination>('home');
const [trainTab, setTrainTab] = createSignal<TrainSubTab>('puzzles');
const [libraryTab, setLibraryTab] = createSignal<LibrarySubTab>('games');
const [customizeTab, setCustomizeTab] = createSignal<CustomizeSubTab>('board');

const [profile, setProfile] = createSignal<UserProfile | null>(null);
const [boardPrefs, setBoardPrefsSignal] = createSignal<BoardPreferences>(readStoredBoardPrefs());
const [bloodStatus, setBloodStatus] = createSignal<BloodStatusSummary | null>(null);
const [commandOpen, setCommandOpen] = createSignal(false);
const [analysisTransfer, setAnalysisTransfer] = createSignal<AnalysisTransfer | null>(null);

// Native devand-ui runtime state (19 themes, light/dark/system, 7 nav styles, motion scale)
const [devandTheme, setDevandThemeSignal] = createSignal<ThemeId>('obsidian');
const [devandScheme, setDevandSchemeSignal] = createSignal<ColorScheme>('dark');
const [resolvedScheme, setResolvedSchemeSignal] = createSignal<ResolvedScheme>('dark');
const [devandNavStyle, setDevandNavStyleSignal] = createSignal<NavStyleId>(readInitialNavStyle());
const [motionScale, setMotionScaleSignal] = createSignal<number>(readInitialMotionScale());
const [reducedMotionOverride, setReducedMotionOverrideSignal] = createSignal<boolean>(false);

let themeController: ThemeController | null = null;
let toastHost: ToastHost | null = null;

export function initDevandRuntime(): () => void {
  if (typeof document === 'undefined') return () => {};

  applyDocumentLanguage(lang());
  const initialScale = motionScale();
  document.documentElement.style.setProperty('--motion-scale', String(initialScale));

  themeController?.cleanup();
  themeController = initTheme({
    storageKey: THEME_STORAGE_KEY,
    defaultTheme: 'obsidian',
    defaultScheme: 'dark',
    onChange: ({ theme, scheme, resolvedScheme: resolved }) => {
      setDevandThemeSignal(theme);
      setDevandSchemeSignal(scheme);
      setResolvedSchemeSignal(resolved);
    },
  });

  setDevandThemeSignal(themeController.getTheme());
  setDevandSchemeSignal(themeController.getScheme());
  setResolvedSchemeSignal(themeController.getResolvedScheme());

  toastHost?.cleanup();
  toastHost = createToastHost({ maxToasts: 3 });

  return () => {
    toastHost?.cleanup();
    toastHost = null;
    themeController?.cleanup();
    themeController = null;
  };
}

export function setDevandTheme(themeId: ThemeId, transition = true): void {
  if (themeController) {
    themeController.setTheme(themeId, { transition, persist: true });
  } else if (typeof document !== 'undefined') {
    document.documentElement.dataset.theme = themeId;
    setDevandThemeSignal(themeId);
  }
}

export function setDevandScheme(scheme: ColorScheme, transition = true): void {
  if (themeController) {
    themeController.setScheme(scheme, { transition, persist: true });
  } else if (typeof document !== 'undefined') {
    document.documentElement.dataset.scheme = scheme;
    setDevandSchemeSignal(scheme);
  }
  try {
    if (scheme === 'light' || scheme === 'dark') {
      localStorage.setItem('escaque-ui-theme', scheme);
    }
  } catch {
    // ignore
  }
}

export function setDevandNavStyle(styleId: NavStyleId): void {
  if (!VALID_NAV_IDS.has(styleId) || styleId === devandNavStyle()) return;
  const navEl = typeof document !== 'undefined' ? document.querySelector('.app-nav') : null;
  navEl?.classList.add('is-nav-transitioning');

  const commit = () => {
    setDevandNavStyleSignal(styleId);
    try {
      localStorage.setItem(NAV_STORAGE_KEY, styleId);
    } catch {
      // ignore
    }
  };

  runViewTransition(commit, {
    onFinished: () => {
      navEl?.classList.remove('is-nav-transitioning');
    },
  });
}

export function setMotionScaleValue(scale: number): void {
  const clamped = Math.max(0.5, Math.min(4, scale));
  setMotionScaleSignal(clamped);
  if (typeof document !== 'undefined') {
    document.documentElement.style.setProperty('--motion-scale', String(clamped));
  }
  try {
    localStorage.setItem(MOTION_STORAGE_KEY, String(clamped));
  } catch {
    // ignore
  }
}

export function setReducedMotionOverride(enabled: boolean): void {
  setReducedMotionOverrideSignal(enabled);
  if (typeof document !== 'undefined') {
    if (enabled) {
      document.documentElement.dataset.reducedMotion = 'true';
    } else {
      delete document.documentElement.dataset.reducedMotion;
    }
  }
}

export function applyUiTheme(theme: UiTheme): void {
  setDevandScheme(theme, false);
}

export function showToast(
  message: string,
  kind: 'ok' | 'err' | 'warn' | 'info' = 'info',
  opts?: { action?: { label?: string; onClick?: () => void } | null; duration?: number }
): void {
  const variantMap: Record<typeof kind, ToastVariant> = {
    ok: 'success',
    err: 'error',
    warn: 'warning',
    info: 'info',
  };
  if (!toastHost && typeof document !== 'undefined') {
    toastHost = createToastHost({ maxToasts: 3 });
  }
  toastHost?.show({
    message,
    variant: variantMap[kind],
    duration: opts?.duration ?? 3600,
    action: opts?.action ?? null,
  });
}

/** Navigate to any top-level destination or legacy module key (setting its sub-tab automatically). */
export function setModule(target: NavModule): void {
  switch (target) {
    case 'home':
    case 'dashboard':
      prefetchDestination('home');
      setActiveDestinationSignal('home');
      break;
    case 'analyze':
    case 'analysis':
      prefetchDestination('analyze');
      setActiveDestinationSignal('analyze');
      break;
    case 'play':
      prefetchDestination('play');
      setActiveDestinationSignal('play');
      break;
    case 'train':
      prefetchDestination('train');
      setActiveDestinationSignal('train');
      break;
    case 'tactics':
      setTrainTab('puzzles');
      prefetchDestination('train');
      setActiveDestinationSignal('train');
      break;
    case 'openings':
      setTrainTab('openings');
      prefetchDestination('train');
      setActiveDestinationSignal('train');
      break;
    case 'endgames':
      setTrainTab('endgames');
      prefetchDestination('train');
      setActiveDestinationSignal('train');
      break;
    case 'calculation':
      setTrainTab('vision');
      prefetchDestination('train');
      setActiveDestinationSignal('train');
      break;
    case 'library':
      prefetchDestination('library');
      setActiveDestinationSignal('library');
      break;
    case 'database':
      setLibraryTab('games');
      prefetchDestination('library');
      setActiveDestinationSignal('library');
      break;
    case 'broadcasts':
      setLibraryTab('broadcasts');
      prefetchDestination('library');
      setActiveDestinationSignal('library');
      break;
    case 'studies':
      setLibraryTab('studies');
      prefetchDestination('library');
      setActiveDestinationSignal('library');
      break;
    case 'books':
      setLibraryTab('books');
      prefetchDestination('library');
      setActiveDestinationSignal('library');
      break;
    case 'customize':
    case 'settings':
      prefetchDestination('customize');
      setActiveDestinationSignal('customize');
      break;
  }
}

export function openCustomizeTab(tab: CustomizeSubTab): void {
  setCustomizeTab(tab);
  prefetchDestination('customize');
  setActiveDestinationSignal('customize');
}

export function openInAnalysis(transfer: AnalysisTransfer): void {
  setAnalysisTransfer({ newTab: true, ...transfer });
  prefetchDestination('analyze');
  setActiveDestinationSignal('analyze');
}

export function consumeAnalysisTransfer(): AnalysisTransfer | null {
  const current = analysisTransfer();
  if (current) setAnalysisTransfer(null);
  return current;
}

export async function loadProfile(): Promise<UserProfile | null> {
  try {
    const res = await api.get<UserProfile>('/api/profile');
    setProfile(res);
    const normalized = normalizeBoardPreferences(res as unknown as Partial<Record<string, unknown>>);
    setBoardPrefsSignal(normalized);
    writeStoredBoardPrefs(normalized);

    if (!hasStoredLanguagePreference() && res.language) {
      setLangLocal(normalizeLanguage(res.language));
    }

    try {
      const stored = localStorage.getItem(THEME_STORAGE_KEY);
      if (!stored && (res.uiTheme === 'light' || res.uiTheme === 'dark')) {
        setDevandScheme(res.uiTheme, false);
      }
    } catch {
      // ignore
    }
    return res;
  } catch {
    return null;
  }
}

export async function loadBloodStatus(): Promise<BloodStatusSummary | null> {
  try {
    const res = await api.get<BloodStatusSummary>('/api/blood/status');
    setBloodStatus(res);
    return res;
  } catch {
    return null;
  }
}

export async function updateProfile(patch: Partial<UserProfile>): Promise<UserProfile | null> {
  try {
    const updated = await api.patch<UserProfile>('/api/profile', patch);
    setProfile(updated);
    const normalized = normalizeBoardPreferences(updated as unknown as Partial<Record<string, unknown>>);
    setBoardPrefsSignal(normalized);
    writeStoredBoardPrefs(normalized);
    if (patch.uiTheme) {
      setDevandScheme(updated.uiTheme === 'light' ? 'light' : 'dark', true);
    }
    if (patch.language) {
      setLangLocal(normalizeLanguage(updated.language));
    }
    return updated;
  } catch (err) {
    showToast(
      err instanceof Error
        ? err.message
        : tr('Could not update profile.', 'No se pudo actualizar el perfil.'),
      'err'
    );
    return null;
  }
}

export async function switchLanguage(next: AppLanguage): Promise<void> {
  const normalized = normalizeLanguage(next);
  if (normalized === lang()) return;
  setLangLocal(normalized);
  const nextPrefs = normalizeBoardPreferences({ ...boardPrefs(), language: normalized });
  setBoardPrefsSignal(nextPrefs);
  writeStoredBoardPrefs(nextPrefs);
  try {
    const updated = await api.patch<UserProfile>('/api/profile', { language: normalized });
    setProfile(updated);
  } catch {
    // Applied locally even if backend is offline
  }
  showToast(normalized === 'es' ? 'Idioma cambiado a Español' : 'Language switched to English', 'info', {
    duration: 2000,
  });
}

export async function updateBoardPrefs(patch: Partial<BoardPreferences>): Promise<void> {
  const next = normalizeBoardPreferences({ ...boardPrefs(), ...patch });
  setBoardPrefsSignal(next);
  writeStoredBoardPrefs(next);
  try {
    const updated = await api.patch<UserProfile>('/api/profile', patch);
    setProfile(updated);
  } catch {
    // Applied locally and persisted in localStorage
  }
}

export async function applyCuratedPreset(preset: CuratedPreset): Promise<void> {
  setDevandTheme(preset.devandTheme, true);
  setDevandScheme(preset.scheme, true);
  const nextPrefs = normalizeBoardPreferences({
    ...boardPrefs(),
    boardTheme: preset.boardTheme,
    pieceSet: preset.pieceSet,
  });
  setBoardPrefsSignal(nextPrefs);
  writeStoredBoardPrefs(nextPrefs);

  try {
    const updated = await api.patch<UserProfile>('/api/profile', {
      boardTheme: preset.boardTheme,
      pieceSet: preset.pieceSet,
      uiTheme: preset.scheme,
    });
    setProfile(updated);
  } catch {
    // Applied locally
  }

  const presetLabel = lang() === 'es' ? preset.labelEs : preset.labelEn;
  showToast(tr(`Preset applied: ${presetLabel}`, `Estilo aplicado: ${presetLabel}`), 'ok', {
    duration: 2200,
  });
}

export async function resetBoardPrefs(): Promise<void> {
  await updateBoardPrefs({
    pieceSet: DEFAULT_BOARD_PREFERENCES.pieceSet,
    boardTheme: DEFAULT_BOARD_PREFERENCES.boardTheme,
    boardCoords: DEFAULT_BOARD_PREFERENCES.boardCoords,
    boardAnimMs: DEFAULT_BOARD_PREFERENCES.boardAnimMs,
    boardRadius: DEFAULT_BOARD_PREFERENCES.boardRadius,
    showDestinations: DEFAULT_BOARD_PREFERENCES.showDestinations,
    showLastMove: DEFAULT_BOARD_PREFERENCES.showLastMove,
    soundEnabled: DEFAULT_BOARD_PREFERENCES.soundEnabled,
  });
  showToast(
    tr('Board reset to Nordic Ice and Cburnett.', 'Tablero restablecido a Hielo Azul y Cburnett.'),
    'info'
  );
}

export async function toggleNotation(): Promise<void> {
  const cur = profile();
  const next = cur?.notation === 'es' ? 'en' : 'es';
  await updateProfile({ notation: next });
  showToast(
    next === 'es'
      ? tr('Notation: Spanish (R, D, T, A, C)', 'Notación en español (R, D, T, A, C)')
      : tr('Notation: International (K, Q, R, B, N)', 'Notación internacional (K, Q, R, B, N)'),
    'info'
  );
}

export async function toggleUiTheme(): Promise<void> {
  const next: UiTheme = resolvedScheme() === 'light' ? 'dark' : 'light';
  setDevandScheme(next, true);
  await updateProfile({ uiTheme: next });
}

export {
  activeDestination,
  bloodStatus,
  boardPrefs,
  commandOpen,
  customizeTab,
  devandNavStyle,
  devandScheme,
  devandTheme,
  libraryTab,
  motionScale,
  prefetchDestination,
  profile,
  reducedMotionOverride,
  resolvedScheme,
  setCommandOpen,
  setCustomizeTab,
  setLibraryTab,
  setTrainTab,
  trainTab,
};
