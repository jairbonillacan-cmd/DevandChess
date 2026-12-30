import { type AppLanguage, DEFAULT_LANGUAGE, normalizeLanguage } from '@escaque/shared';
import { createSignal } from 'solid-js';

export type { AppLanguage };

export const LANG_STORAGE_KEY = 'devandchess-lang';

function readInitialLanguage(): AppLanguage {
  try {
    const saved = localStorage.getItem(LANG_STORAGE_KEY);
    if (saved === 'en' || saved === 'es') return saved;
  } catch {
    // ignore storage access errors
  }
  return DEFAULT_LANGUAGE;
}

const [lang, setLangSignal] = createSignal<AppLanguage>(readInitialLanguage());

export function applyDocumentLanguage(next: AppLanguage): void {
  if (typeof document === 'undefined') return;
  document.documentElement.lang = next === 'es' ? 'es-MX' : 'en';
}

export function setLangLocal(next: AppLanguage): void {
  const normalized = normalizeLanguage(next, DEFAULT_LANGUAGE);
  setLangSignal(normalized);
  applyDocumentLanguage(normalized);
  try {
    localStorage.setItem(LANG_STORAGE_KEY, normalized);
  } catch {
    // ignore storage quota
  }
}

export function hasStoredLanguagePreference(): boolean {
  try {
    const saved = localStorage.getItem(LANG_STORAGE_KEY);
    return saved === 'en' || saved === 'es';
  } catch {
    return false;
  }
}

export function localeTag(): 'en-US' | 'es-MX' {
  return lang() === 'es' ? 'es-MX' : 'en-US';
}

/** Concise reactive bilingual helper for SolidJS JSX & UI copy. */
export function tr(en: string, es: string): string {
  return lang() === 'es' ? es : en;
}

/**
 * Formats a player's display name for the active interface language, translating legacy
 * default names (`Jugador` <-> `Player`) while leaving custom user names untouched.
 */
export function formatPlayerDisplayName(
  name: string | null | undefined,
  currentLang: AppLanguage = lang()
): string {
  const trimmed = name?.trim();
  if (!trimmed) {
    return currentLang === 'es' ? 'Jugador' : 'Player';
  }
  const lower = trimmed.toLowerCase();
  if (lower === 'jugador' && currentLang === 'en') return 'Player';
  if (lower === 'player' && currentLang === 'es') return 'Jugador';
  return trimmed;
}

const DICT = {
  'app.name': { en: 'DevandChess', es: 'DevandChess' },
  'app.alpha': { en: 'Alpha', es: 'Alpha' },
  'app.tagline': { en: 'Local Chess Studio', es: 'Estudio Local de Ajedrez' },

  // 6 calm primary destinations
  'nav.home': { en: 'Home', es: 'Inicio' },
  'nav.home.desc': {
    en: 'Daily overview and quick-start actions',
    es: 'Resumen diario y accesos rápidos',
  },
  'nav.analyze': { en: 'Analyze', es: 'Analizar' },
  'nav.analyze.desc': {
    en: 'Multi-tab board, engines, explorer and notes',
    es: 'Análisis multi-pestaña, motores, explorador y notas',
  },
  'nav.play': { en: 'Play', es: 'Jugar' },
  'nav.play.desc': {
    en: 'Play against Maia-3, Stockfish or Lc0',
    es: 'Juega contra Maia-3, Stockfish o Lc0',
  },
  'nav.train': { en: 'Train', es: 'Entrenar' },
  'nav.train.desc': {
    en: 'Puzzles, openings, endgames and board vision',
    es: 'Puzzles, aperturas, finales y visión del tablero',
  },
  'nav.library': { en: 'Library', es: 'Biblioteca' },
  'nav.library.desc': {
    en: 'Games, live tournaments, studies and PDF scanner',
    es: 'Partidas, torneos en vivo, estudios y escáner PDF',
  },
  'nav.customize': { en: 'Customize', es: 'Personalizar' },
  'nav.customize.desc': {
    en: 'Board looks, pieces, themes, language and engines',
    es: 'Tablero, piezas, temas, idioma y motores',
  },

  // Train hub tabs
  'train.puzzles': { en: 'Puzzles', es: 'Puzzles' },
  'train.openings': { en: 'Openings', es: 'Aperturas' },
  'train.endgames': { en: 'Endgames', es: 'Finales' },
  'train.vision': { en: 'Board Vision', es: 'Visión' },

  // Library hub tabs
  'library.games': { en: 'My Games', es: 'Mis Partidas' },
  'library.broadcasts': { en: 'Live Tournaments', es: 'Torneos en Vivo' },
  'library.studies': { en: 'Studies & Classics', es: 'Estudios y Clásicas' },
  'library.books': { en: 'PDF Scanner', es: 'Escáner PDF' },

  // Customize hub tabs
  'customize.board': { en: 'Board & Pieces', es: 'Tablero y Piezas' },
  'customize.appearance': { en: 'App Theme & Language', es: 'Tema e Idioma' },
  'customize.engines': { en: 'Engines & Advanced', es: 'Motores y Avanzado' },

  // Header & shell chrome
  'shell.jumpTo': { en: 'Jump to…', es: 'Ir a…' },
  'shell.quickCustomize': { en: 'Quick Customize', es: 'Personalizar rápido' },
  'shell.customize': { en: 'Customize', es: 'Personalizar' },
  'shell.openFullCustomize': { en: 'Open full Customize', es: 'Abrir Personalizar completo' },
  'shell.cmdkPlaceholder': {
    en: 'Jump to any screen, tool, or setting…',
    es: 'Ir a cualquier pantalla, herramienta o ajuste…',
  },
  'shell.cmdkEmpty': { en: 'No matching destinations.', es: 'Sin coincidencias.' },
  'shell.shortcuts': { en: 'Shortcuts', es: 'Atajos' },

  // Common buttons & labels
  'common.cancel': { en: 'Cancel', es: 'Cancelar' },
  'common.save': { en: 'Save', es: 'Guardar' },
  'common.saving': { en: 'Saving…', es: 'Guardando…' },
  'common.saved': { en: 'Saved', es: 'Guardado' },
  'common.reset': { en: 'Reset', es: 'Restaurar' },
  'common.close': { en: 'Close', es: 'Cerrar' },
  'common.refresh': { en: 'Refresh', es: 'Actualizar' },
  'common.search': { en: 'Search', es: 'Buscar' },
  'common.white': { en: 'White', es: 'Blancas' },
  'common.black': { en: 'Black', es: 'Negras' },
  'common.copied': { en: 'Copied', es: 'Copiado' },
  'common.analyze': { en: 'Analyze', es: 'Analizar' },
} as const;

export type I18nKey = keyof typeof DICT;

export function t(key: I18nKey): string {
  return DICT[key][lang()];
}

export const language = lang;

export { lang };
