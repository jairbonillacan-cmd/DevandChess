import type { AppLanguage } from '@escaque/shared';
import type { ColorScheme, NavStyleId, ThemeId } from 'devand-ui';
import { Monitor, Moon, Sun } from 'lucide-solid';
import { createMemo, createSignal, For, Show } from 'solid-js';
import { type DevandThemeMeta, NAV_STYLE_IDS, THEME_META_LIST } from '../../lib/devandRuntime';
import { lang, tr } from '../../lib/i18n';
import {
  devandNavStyle,
  devandScheme,
  devandTheme,
  motionScale,
  profile,
  reducedMotionOverride,
  resolvedScheme,
  setDevandNavStyle,
  setDevandScheme,
  setDevandTheme,
  setMotionScaleValue,
  setNotationPreference,
  setReducedMotionOverride,
  showToast,
  switchLanguage,
  updateProfile,
} from '../../store/appStore';
import {
  DuBadge,
  DuMagneticSlider,
  DuPrettyChoice,
  DuRollingNumber,
  DuSwitch,
  DuTooltip,
  type PrettyChoiceOption,
} from './DevandPrimitives';

export interface DuThemeStudioProps {
  compact?: boolean;
}

const ORDERED_THEMES = THEME_META_LIST;
const MOTION_DETENTS = [0, 0.5, 1, 1.5] as const;

interface ThemeTokenPreview {
  readonly accentLight: string;
  readonly accentDark: string;
  readonly surfaceLight: string;
  readonly surfaceDark: string;
  readonly swatchFill?: string;
}

const THEME_PREVIEW_MAP: Readonly<Record<ThemeId, ThemeTokenPreview>> = {
  graphite: {
    accentLight: '#5d5f5f',
    accentDark: '#dfdfde',
    surfaceLight: '#ebe7e7',
    surfaceDark: '#2a2a2a',
  },
  obsidian: {
    accentLight: '#17181c',
    accentDark: '#eceef2',
    surfaceLight: '#efedf0',
    surfaceDark: '#1c1c20',
    swatchFill: 'linear-gradient(135deg, #eceef2 0% 50%, #141519 50% 100%)',
  },
  crimson: { accentLight: '#db3331', accentDark: '#ffb4ac', surfaceLight: '#ffe9e6', surfaceDark: '#372624' },
  amber: { accentLight: '#f7830f', accentDark: '#ffbc8d', surfaceLight: '#ffeade', surfaceDark: '#332820' },
  mint: { accentLight: '#00a843', accentDark: '#00f46b', surfaceLight: '#e6f1e1', surfaceDark: '#222c22' },
  cobalt: { accentLight: '#005eeb', accentDark: '#b3c5ff', surfaceLight: '#ecedfa', surfaceDark: '#272a33' },
  indigo: { accentLight: '#344df6', accentDark: '#bcc2ff', surfaceLight: '#eeecfa', surfaceDark: '#282933' },
  violet: { accentLight: '#6e00f1', accentDark: '#d2bcff', surfaceLight: '#f3ebfb', surfaceDark: '#2c2834' },
  orchid: { accentLight: '#c400e8', accentDark: '#f7acff', surfaceLight: '#fce8f9', surfaceDark: '#322632' },
  blush: { accentLight: '#d97cb9', accentDark: '#ffb3db', surfaceLight: '#f6eef1', surfaceDark: '#362e34' },
  slate: {
    accentLight: '#4d5f80',
    accentDark: '#b4c7ed',
    surfaceLight: '#efedf0',
    surfaceDark: '#292a2c',
    swatchFill: 'linear-gradient(135deg, #4d5f80 0% 52%, #b4c7ed 52% 100%)',
  },
  emerald: { accentLight: '#006d34', accentDark: '#4bd97b', surfaceLight: '#e8f0e5', surfaceDark: '#242c25' },
  tangerine: {
    accentLight: '#f47700',
    accentDark: '#ffc988',
    surfaceLight: '#f2efe0',
    surfaceDark: '#333333',
  },
  glacier: { accentLight: '#0082c4', accentDark: '#96d3ff', surfaceLight: '#e9eef4', surfaceDark: '#252b2f' },
  sapphire: {
    accentLight: '#0045b2',
    accentDark: '#8cb0ff',
    surfaceLight: '#ecedfa',
    surfaceDark: '#1d2236',
    swatchFill: 'linear-gradient(135deg, #003ca8 0% 54%, #6a98ff 54% 100%)',
  },
  aurora: {
    accentLight: '#006874',
    accentDark: '#22d3ee',
    surfaceLight: '#e0f1f6',
    surfaceDark: '#1a2c37',
    swatchFill: 'linear-gradient(135deg, #005863 0% 52%, #22d3ee 52% 100%)',
  },
  mocha: { accentLight: '#8c664a', accentDark: '#c4a68d', surfaceLight: '#ece7e2', surfaceDark: '#3a332e' },
  clover: { accentLight: '#00b82d', accentDark: '#a3ffb7', surfaceLight: '#dfede5', surfaceDark: '#212a25' },
  forest: {
    accentLight: '#113f14',
    accentDark: '#a0d499',
    surfaceLight: '#edefe8',
    surfaceDark: '#282b26',
    swatchFill: 'linear-gradient(135deg, #113f14 0% 52%, #6da867 52% 100%)',
  },
};

interface NavStyleMeta {
  readonly en: string;
  readonly es: string;
  readonly descEn: string;
  readonly descEs: string;
}

const NAV_LABELS: Readonly<Record<NavStyleId, NavStyleMeta>> = {
  'style-1': {
    en: 'Classic Sidebar',
    es: 'Clásica',
    descEn: 'Fixed left sidebar with crisp 1px divider.',
    descEs: 'Barra lateral fija con separador fino de 1px.',
  },
  'style-2': {
    en: 'Rail',
    es: 'Píldoras',
    descEn: 'Centered minimal floating pill rail.',
    descEs: 'Carril centrado de píldoras flotantes.',
  },
  'style-3': {
    en: 'Floating Dock',
    es: 'Dock flotante',
    descEn: 'Translucent glass dock hovering at the bottom.',
    descEs: 'Dock translúcido flotando en el borde inferior.',
  },
  'style-4': {
    en: 'Bento',
    es: 'Bento',
    descEn: 'Sidebar paired with a framed rounded canvas.',
    descEs: 'Barra lateral con lienzo principal enmarcado.',
  },
  'style-5': {
    en: 'Tasks',
    es: 'Tasks',
    descEn: 'Compact 80px icon rail for maximum board width.',
    descEs: 'Carril compacto de iconos para máximo espacio.',
  },
  'style-6': {
    en: 'Top Bar',
    es: 'Tinte suave',
    descEn: 'Frosted top bar accent with soft active tint.',
    descEs: 'Barra superior translúcida con tinte suave.',
  },
  'style-7': {
    en: 'Tunnel',
    es: 'Tunnel',
    descEn: 'Editorial typographic rail with cascading hover scale.',
    descEs: 'Carril tipográfico editorial con escala en cascada.',
  },
};

function NavLayoutWireframe(props: { styleId: NavStyleId; active: boolean }) {
  const accent = () => (props.active ? 'var(--md-sys-color-primary)' : 'var(--md-sys-color-outline)');
  const accentSoft = () =>
    props.active
      ? 'color-mix(in oklab, var(--md-sys-color-primary) 22%, transparent)'
      : 'color-mix(in oklab, var(--md-sys-color-on-surface) 11%, transparent)';
  const mutedLine = 'color-mix(in oklab, var(--md-sys-color-on-surface) 18%, transparent)';
  const surface = 'var(--md-sys-color-background)';
  const panel = 'var(--md-sys-color-surface-container-low)';
  const hairline = 'color-mix(in oklab, var(--md-sys-color-on-surface) 13%, transparent)';

  return (
    <svg
      viewBox="0 0 88 54"
      class="w-full rounded-[6px] block shrink-0"
      style={{
        background: props.styleId === 'style-4' ? panel : surface,
        'box-shadow': `0 0 0 1px ${props.active ? 'var(--dc-active-border)' : hairline} inset`,
      }}
      aria-hidden="true"
    >
      {/* style-1: Classic Sidebar */}
      <Show when={props.styleId === 'style-1'}>
        <rect x="0" y="0" width="24" height="54" fill={panel} />
        <line x1="24" y1="0" x2="24" y2="54" stroke={hairline} stroke-width="1" />
        <rect x="5" y="7" width="12" height="3.5" rx="1.5" fill={mutedLine} />
        <rect x="4" y="15" width="16" height="5.5" rx="2" fill={accentSoft()} />
        <rect x="4" y="16.5" width="1.8" height="2.5" rx="0.9" fill={accent()} />
        <rect x="7.5" y="17" width="9" height="1.6" rx="0.8" fill={accent()} />
        <rect x="6" y="24" width="12" height="2.2" rx="1" fill={mutedLine} />
        <rect x="6" y="30" width="10" height="2.2" rx="1" fill={mutedLine} />
        <rect x="6" y="36" width="13" height="2.2" rx="1" fill={mutedLine} />
        <line x1="24" y1="11" x2="88" y2="11" stroke={hairline} stroke-width="1" />
        <rect x="30" y="17" width="24" height="28" rx="3" fill={panel} stroke={hairline} stroke-width="0.8" />
        <rect x="58" y="17" width="24" height="12" rx="3" fill={panel} stroke={hairline} stroke-width="0.8" />
        <rect x="58" y="33" width="24" height="12" rx="3" fill={panel} stroke={hairline} stroke-width="0.8" />
      </Show>

      {/* style-2: Floating Pill Rail */}
      <Show when={props.styleId === 'style-2'}>
        <rect x="5" y="12" width="13" height="5" rx="2.5" fill={panel} stroke={hairline} stroke-width="0.8" />
        <rect x="5" y="20" width="18" height="6" rx="3" fill={accentSoft()} />
        <rect x="8" y="22.1" width="11" height="1.8" rx="0.9" fill={accent()} />
        <rect x="5" y="29" width="15" height="5" rx="2.5" fill={panel} stroke={hairline} stroke-width="0.8" />
        <rect x="5" y="37" width="12" height="5" rx="2.5" fill={panel} stroke={hairline} stroke-width="0.8" />
        <rect x="29" y="8" width="53" height="38" rx="4" fill={panel} stroke={hairline} stroke-width="0.8" />
        <rect
          x="35"
          y="14"
          width="22"
          height="26"
          rx="2.5"
          fill={surface}
          stroke={hairline}
          stroke-width="0.7"
        />
        <rect
          x="61"
          y="14"
          width="15"
          height="11"
          rx="2.5"
          fill={surface}
          stroke={hairline}
          stroke-width="0.7"
        />
        <rect
          x="61"
          y="29"
          width="15"
          height="11"
          rx="2.5"
          fill={surface}
          stroke={hairline}
          stroke-width="0.7"
        />
      </Show>

      {/* style-3: Floating Dock */}
      <Show when={props.styleId === 'style-3'}>
        <line x1="0" y1="10" x2="88" y2="10" stroke={hairline} stroke-width="1" />
        <rect x="8" y="15" width="34" height="22" rx="3" fill={panel} stroke={hairline} stroke-width="0.8" />
        <rect x="46" y="15" width="34" height="22" rx="3" fill={panel} stroke={hairline} stroke-width="0.8" />
        <rect
          x="19"
          y="39.5"
          width="50"
          height="10.5"
          rx="5.25"
          fill={panel}
          stroke={props.active ? accent() : hairline}
          stroke-width="0.9"
        />
        <circle cx="27" cy="44.75" r="2.4" fill={mutedLine} />
        <rect x="33.5" y="42.1" width="12" height="5.3" rx="2.65" fill={accent()} />
        <circle cx="51" cy="44.75" r="2.4" fill={mutedLine} />
        <circle cx="60" cy="44.75" r="2.4" fill={mutedLine} />
      </Show>

      {/* style-4: Framed Bento */}
      <Show when={props.styleId === 'style-4'}>
        <rect x="5" y="7" width="11" height="3" rx="1.5" fill={mutedLine} />
        <rect
          x="4"
          y="14"
          width="15"
          height="5.5"
          rx="2"
          fill={surface}
          stroke={hairline}
          stroke-width="0.7"
        />
        <rect x="6.5" y="16" width="9" height="1.5" rx="0.75" fill={accent()} />
        <rect x="5" y="23" width="12" height="2.2" rx="1" fill={mutedLine} />
        <rect x="5" y="29" width="10" height="2.2" rx="1" fill={mutedLine} />
        <rect x="5" y="35" width="11" height="2.2" rx="1" fill={mutedLine} />
        <rect
          x="23"
          y="4.5"
          width="60.5"
          height="45"
          rx="5.5"
          fill={surface}
          stroke={props.active ? accent() : hairline}
          stroke-width="1"
        />
        <rect x="28" y="10" width="25" height="34" rx="3" fill={panel} stroke={hairline} stroke-width="0.7" />
        <rect x="57" y="10" width="21" height="15" rx="3" fill={panel} stroke={hairline} stroke-width="0.7" />
        <rect x="57" y="29" width="21" height="15" rx="3" fill={panel} stroke={hairline} stroke-width="0.7" />
      </Show>

      {/* style-5: Tasks Compact Icon Rail */}
      <Show when={props.styleId === 'style-5'}>
        <circle cx="9.5" cy="10" r="3.5" fill={panel} stroke={hairline} stroke-width="0.8" />
        <rect x="5.5" y="16.5" width="8" height="8" rx="2.4" fill={accent()} />
        <circle cx="9.5" cy="30.5" r="3.5" fill={panel} stroke={hairline} stroke-width="0.8" />
        <circle cx="9.5" cy="40" r="3.5" fill={panel} stroke={hairline} stroke-width="0.8" />
        <line x1="18" y1="0" x2="18" y2="54" stroke={hairline} stroke-width="0.8" />
        <rect
          x="23"
          y="8"
          width="37"
          height="38"
          rx="3.5"
          fill={panel}
          stroke={hairline}
          stroke-width="0.8"
        />
        <rect
          x="64"
          y="8"
          width="18"
          height="17"
          rx="3.5"
          fill={panel}
          stroke={hairline}
          stroke-width="0.8"
        />
        <rect
          x="64"
          y="29"
          width="18"
          height="17"
          rx="3.5"
          fill={panel}
          stroke={hairline}
          stroke-width="0.8"
        />
      </Show>

      {/* style-6: Top Bar + Soft Tint */}
      <Show when={props.styleId === 'style-6'}>
        <rect x="0" y="0" width="22" height="54" fill={surface} />
        <line x1="22" y1="0" x2="22" y2="54" stroke={hairline} stroke-width="1" />
        <rect x="3.5" y="13" width="15" height="5.5" rx="2" fill={accentSoft()} />
        <rect x="6" y="15" width="9" height="1.6" rx="0.8" fill={accent()} />
        <rect x="5" y="22.5" width="11" height="2" rx="1" fill={mutedLine} />
        <rect x="5" y="28.5" width="9.5" height="2" rx="1" fill={mutedLine} />
        <rect x="5" y="34.5" width="12" height="2" rx="1" fill={mutedLine} />
        <rect x="22.5" y="0" width="65.5" height="11.5" fill={accentSoft()} />
        <line x1="22" y1="11.5" x2="88" y2="11.5" stroke={hairline} stroke-width="1" />
        <rect x="28" y="4.5" width="18" height="2.6" rx="1.3" fill={accent()} />
        <circle cx="79" cy="5.8" r="2.2" fill={mutedLine} />
        <circle cx="72" cy="5.8" r="2.2" fill={mutedLine} />
        <rect
          x="28"
          y="17"
          width="54"
          height="30"
          rx="3.5"
          fill={panel}
          stroke={hairline}
          stroke-width="0.8"
        />
      </Show>

      {/* style-7: Tunnel Editorial Cascading Scale */}
      <Show when={props.styleId === 'style-7'}>
        <circle cx="9.5" cy="9" r="3" fill={panel} stroke={hairline} stroke-width="0.8" />
        <line x1="28" y1="0" x2="28" y2="54" stroke={hairline} stroke-width="1" />
        <rect x="6" y="16" width="10" height="2.2" rx="1.1" fill={mutedLine} />
        <rect x="6" y="21.5" width="14" height="2.8" rx="1.4" fill={mutedLine} />
        <rect x="6" y="27.5" width="18.5" height="4.2" rx="1.8" fill={accent()} />
        <rect x="6" y="34.8" width="14" height="2.8" rx="1.4" fill={mutedLine} />
        <rect x="6" y="40.8" width="10" height="2.2" rx="1.1" fill={mutedLine} />
        <rect x="34" y="9" width="48" height="16" rx="6" fill={panel} stroke={hairline} stroke-width="0.8" />
        <rect x="34" y="29" width="48" height="16" rx="6" fill={panel} stroke={hairline} stroke-width="0.8" />
      </Show>
    </svg>
  );
}

export function DuThemeStudio(props: DuThemeStudioProps) {
  const [hoveredThemeId, setHoveredThemeId] = createSignal<ThemeId | null>(null);
  const [subHalfScale, setSubHalfScale] = createSignal<number | null>(null);

  let paletteGridEl: HTMLFieldSetElement | undefined;
  let navGridEl: HTMLFieldSetElement | undefined;

  const activeThemeObj = createMemo<DevandThemeMeta>(
    () => ORDERED_THEMES.find((t) => t.id === devandTheme()) ?? ORDERED_THEMES[0]
  );

  const previewThemeObj = createMemo<DevandThemeMeta>(() => {
    const hoverId = hoveredThemeId();
    if (!hoverId) return activeThemeObj();
    return ORDERED_THEMES.find((t) => t.id === hoverId) ?? activeThemeObj();
  });

  const isPreviewingOther = () => hoveredThemeId() !== null && hoveredThemeId() !== devandTheme();

  const schemeOptions = createMemo<ReadonlyArray<PrettyChoiceOption<ColorScheme>>>(() => [
    {
      id: 'light',
      label: tr('Light', 'Claro'),
      icon: () => <Sun class="h-3.5 w-3.5 shrink-0" aria-hidden="true" />,
    },
    {
      id: 'dark',
      label: tr('Dark', 'Oscuro'),
      icon: () => <Moon class="h-3.5 w-3.5 shrink-0" aria-hidden="true" />,
    },
    {
      id: 'system',
      label: tr('System', 'Sistema'),
      icon: () => <Monitor class="h-3.5 w-3.5 shrink-0" aria-hidden="true" />,
    },
  ]);

  const langOptions = createMemo<ReadonlyArray<PrettyChoiceOption<AppLanguage>>>(() => [
    { id: 'en', label: 'English' },
    { id: 'es', label: 'Español' },
  ]);

  const notationOptions = createMemo<ReadonlyArray<PrettyChoiceOption<'en' | 'es'>>>(() => [
    { id: 'en', label: 'K Q R B N' },
    { id: 'es', label: 'R D T A C' },
  ]);

  const motionDetentOptions = createMemo<ReadonlyArray<PrettyChoiceOption<string>>>(() => [
    { id: '0', label: tr('Off', '0%') },
    { id: '0.5', label: tr('Snappy', 'Ágil') },
    { id: '1', label: tr('Natural', 'Natural') },
    { id: '1.5', label: tr('Smooth', 'Suave') },
  ]);

  const currentMotionValue = () => {
    if (reducedMotionOverride()) return 0;
    const sub = subHalfScale();
    if (sub !== null) return sub;
    return Math.max(0, Math.min(1.5, motionScale()));
  };

  const effectiveMotionPct = () => Math.round(currentMotionValue() * 100);

  const activeMotionDetentId = () => {
    const cur = currentMotionValue();
    if (cur <= 0.03) return '0';
    if (Math.abs(cur - 0.5) < 0.04) return '0.5';
    if (Math.abs(cur - 1) < 0.04) return '1';
    if (Math.abs(cur - 1.5) < 0.04) return '1.5';
    return '';
  };

  const handleMotionScaleChange = (next: number) => {
    const clamped = Math.max(0, Math.min(1.5, Number(next.toFixed(2))));
    if (clamped <= 0.02) {
      setSubHalfScale(null);
      setReducedMotionOverride(true);
      if (typeof document !== 'undefined') {
        document.documentElement.style.setProperty('--motion-scale', '0');
      }
      return;
    }

    if (reducedMotionOverride()) {
      setReducedMotionOverride(false);
    }

    if (clamped < 0.5) {
      setSubHalfScale(clamped);
      if (typeof document !== 'undefined') {
        document.documentElement.style.setProperty('--motion-scale', String(clamped));
      }
      return;
    }

    setSubHalfScale(null);
    setMotionScaleValue(clamped);
  };

  const handleReducedMotionToggle = (checked: boolean) => {
    setSubHalfScale(null);
    setReducedMotionOverride(checked);
    if (checked) {
      if (typeof document !== 'undefined') {
        document.documentElement.style.setProperty('--motion-scale', '0');
      }
    } else {
      const restored = Math.max(0.5, Math.min(1.5, motionScale()));
      setMotionScaleValue(restored);
    }
  };

  const handleSelectTheme = (id: ThemeId) => {
    setDevandTheme(id, true);
    const meta = ORDERED_THEMES.find((t) => t.id === id);
    showToast(tr(`Palette: ${meta?.label ?? id}`, `Paleta: ${meta?.label ?? id}`), 'info', {
      duration: 1800,
    });
  };

  const handleSelectScheme = (scheme: ColorScheme) => {
    setDevandScheme(scheme, true);
    if (scheme === 'dark' || scheme === 'light') {
      void updateProfile({ uiTheme: scheme });
    }
  };

  const handleSelectNav = (id: NavStyleId) => {
    setDevandNavStyle(id);
    const meta = NAV_LABELS[id];
    const label = lang() === 'es' ? meta.es : meta.en;
    showToast(tr(`Navigation: ${label}`, `Navegación: ${label}`), 'info', { duration: 1800 });
  };

  const handlePaletteKeyDown = (e: KeyboardEvent, idx: number) => {
    const len = ORDERED_THEMES.length;
    let nextIdx = -1;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') nextIdx = (idx + 1) % len;
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') nextIdx = (idx - 1 + len) % len;
    else if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = len - 1;
    if (nextIdx >= 0) {
      e.preventDefault();
      const target = ORDERED_THEMES[nextIdx];
      handleSelectTheme(target.id);
      paletteGridEl
        ?.querySelector<HTMLButtonElement>(`button[data-theme-id="${CSS.escape(target.id)}"]`)
        ?.focus();
    }
  };

  const handleNavKeyDown = (e: KeyboardEvent, idx: number) => {
    const len = NAV_STYLE_IDS.length;
    let nextIdx = -1;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') nextIdx = (idx + 1) % len;
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') nextIdx = (idx - 1 + len) % len;
    else if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = len - 1;
    if (nextIdx >= 0) {
      e.preventDefault();
      const target = NAV_STYLE_IDS[nextIdx];
      handleSelectNav(target);
      navGridEl?.querySelector<HTMLButtonElement>(`button[data-nav-id="${CSS.escape(target)}"]`)?.focus();
    }
  };

  const getThemeDotTokens = (theme: DevandThemeMeta) => {
    const preview = THEME_PREVIEW_MAP[theme.id];
    const isDark = resolvedScheme() === 'dark';
    const canvas = isDark ? theme.darkBg : theme.lightBg;
    const primarySwatch = preview.swatchFill
      ? preview.swatchFill
      : `linear-gradient(135deg, ${theme.swatch} 0% 66%, ${canvas} 66% 100%)`;
    return {
      canvas,
      surface: isDark ? preview.surfaceDark : preview.surfaceLight,
      accent: isDark ? preview.accentDark : preview.accentLight,
      swatchBg: primarySwatch,
    };
  };

  const previewTokens = createMemo(() => getThemeDotTokens(previewThemeObj()));

  return (
    <div class="simple-container direction-column gap-10">
      {/* 1. Compact 3-Column Preferences Strip (Language · Notation · Appearance) */}
      <div class="content-box surface-container-low" style={{ padding: '12px 14px', gap: '0' }}>
        <div class={props.compact ? 'grid grid-cols-1 gap-3' : 'grid grid-cols-1 gap-3 md:grid-cols-3'}>
          <div class="flex flex-col gap-1.5 min-w-0">
            <div class="flex items-baseline justify-between gap-2">
              <span class="label-large on-surface-text">{tr('Language', 'Idioma')}</span>
              <span class="body-small outline-text">{tr('Instant', 'Al instante')}</span>
            </div>
            <DuPrettyChoice
              compact
              ariaLabel={tr('Interface language', 'Idioma de la interfaz')}
              value={lang()}
              onChange={(val) => void switchLanguage(val)}
              options={langOptions()}
            />
          </div>

          <div
            class={
              props.compact
                ? 'flex flex-col gap-1.5 pt-2.5 min-w-0'
                : 'flex flex-col gap-1.5 pt-2.5 min-w-0 md:border-s md:border-[var(--border-subtle)] md:ps-3 md:pt-0'
            }
            style={props.compact ? { 'border-block-start': '1px solid var(--border-subtle)' } : undefined}
          >
            <div class="flex items-baseline justify-between gap-2">
              <span class="label-large on-surface-text">{tr('Piece Notation', 'Notación')}</span>
              <span class="body-small outline-text">{tr('Algebraic', 'Algebraica')}</span>
            </div>
            <DuPrettyChoice
              compact
              ariaLabel={tr('Chess move notation', 'Notación algebraica')}
              value={(profile()?.notation ?? 'en') as 'en' | 'es'}
              onChange={(val) => void setNotationPreference(val)}
              options={notationOptions()}
              class="font-mono"
            />
          </div>

          <div
            class={
              props.compact
                ? 'flex flex-col gap-1.5 pt-2.5 min-w-0'
                : 'flex flex-col gap-1.5 pt-2.5 min-w-0 md:border-s md:border-[var(--border-subtle)] md:ps-3 md:pt-0'
            }
            style={props.compact ? { 'border-block-start': '1px solid var(--border-subtle)' } : undefined}
          >
            <div class="flex items-baseline justify-between gap-2">
              <span class="label-large on-surface-text">{tr('Appearance', 'Apariencia')}</span>
              <span class="body-small outline-text truncate">
                {devandScheme() === 'system'
                  ? `${tr('System', 'Sistema')} → ${
                      resolvedScheme() === 'dark' ? tr('Dark', 'Oscuro') : tr('Light', 'Claro')
                    }`
                  : `${activeThemeObj().label} · ${
                      resolvedScheme() === 'dark' ? tr('Dark', 'Oscuro') : tr('Light', 'Claro')
                    }`}
              </span>
            </div>
            <DuPrettyChoice
              compact
              ariaLabel={tr('Color appearance', 'Esquema de color')}
              value={devandScheme()}
              onChange={handleSelectScheme}
              options={schemeOptions()}
            />
          </div>
        </div>
      </div>

      {/* 2. 19 Curated Palettes — crisp swatches with live tri-dot token preview */}
      <div class="content-box surface-container-low gap-10" style={{ padding: '12px 14px' }}>
        <div class="simple-container justify-between align-center gap-8 wrap">
          <div class="flex items-center gap-2 min-w-0">
            <div class="title-small on-surface-text shrink-0">{tr('Color Palettes', 'Paletas de color')}</div>
            <DuBadge tone={isPreviewingOther() ? 'primary' : 'neutral'} size="xs" class="truncate">
              <span class="inline-flex items-center gap-1.5">
                <span class="inline-flex items-center -space-x-1 shrink-0" aria-hidden="true">
                  <span
                    class="inline-block h-2.5 w-2.5 rounded-full"
                    style={{
                      background: previewTokens().canvas,
                      'box-shadow':
                        '0 0 0 1px color-mix(in oklab, var(--md-sys-color-on-surface) 28%, transparent)',
                    }}
                  />
                  <span
                    class="inline-block h-2.5 w-2.5 rounded-full"
                    style={{
                      background: previewTokens().surface,
                      'box-shadow':
                        '0 0 0 1px color-mix(in oklab, var(--md-sys-color-on-surface) 28%, transparent)',
                    }}
                  />
                  <span
                    class="inline-block h-2.5 w-2.5 rounded-full"
                    style={{
                      background: previewTokens().accent,
                      'box-shadow':
                        '0 0 0 1px color-mix(in oklab, var(--md-sys-color-on-surface) 32%, transparent)',
                    }}
                  />
                </span>
                <span>{previewThemeObj().label}</span>
              </span>
            </DuBadge>
          </div>
          <DuBadge tone="neutral" size="xs" mono>
            <DuRollingNumber value={ORDERED_THEMES.length} />
          </DuBadge>
        </div>

        <fieldset
          ref={paletteGridEl}
          class={`theme-picker-grid ${props.compact ? 'theme-picker-grid--compact' : ''}`}
          aria-label={tr('Select app color palette', 'Seleccionar paleta de color')}
          style={{ border: 'none', padding: 0, margin: 0 }}
        >
          <For each={ORDERED_THEMES}>
            {(t, idx) => {
              const isSelected = () => devandTheme() === t.id;
              const tokens = () => getThemeDotTokens(t);
              return (
                <DuTooltip text={t.label} class="w-full">
                  {(hintId) => (
                    <button
                      type="button"
                      {...({ interestfor: hintId } as Record<string, string>)}
                      data-theme-id={t.id}
                      class={`color-ball ${isSelected() ? 'active' : ''}`}
                      aria-label={`${tr('Theme', 'Tema')} ${t.label}`}
                      aria-pressed={isSelected() ? 'true' : 'false'}
                      style={{ background: tokens().swatchBg }}
                      onPointerEnter={() => setHoveredThemeId(t.id)}
                      onPointerLeave={() => setHoveredThemeId((prev) => (prev === t.id ? null : prev))}
                      onFocus={() => setHoveredThemeId(t.id)}
                      onBlur={() => setHoveredThemeId((prev) => (prev === t.id ? null : prev))}
                      onKeyDown={(e) => handlePaletteKeyDown(e, idx())}
                      onClick={() => handleSelectTheme(t.id)}
                    >
                      <span
                        class="color-ball__dot-check"
                        aria-hidden="true"
                        style={{
                          'box-shadow': '0 0 0 1.5px rgba(0, 0, 0, 0.42), 0 1px 4px rgba(0, 0, 0, 0.38)',
                        }}
                      />
                    </button>
                  )}
                </DuTooltip>
              );
            }}
          </For>
        </fieldset>
      </div>

      {/* 3. 7 Navigation Layouts — miniature visual wireframes */}
      <div class="content-box surface-container-low gap-8" style={{ padding: '12px 14px' }}>
        <div class="simple-container justify-between align-center gap-8">
          <div class="flex items-center gap-2 min-w-0">
            <div class="title-small on-surface-text shrink-0">
              {tr('Navigation Layout', 'Estilo de navegación')}
            </div>
            <Show when={!props.compact}>
              <span class="body-small outline-text truncate">
                {'· '}
                {lang() === 'es' ? NAV_LABELS[devandNavStyle()].descEs : NAV_LABELS[devandNavStyle()].descEn}
              </span>
            </Show>
          </div>
          <DuBadge tone="neutral" size="xs" mono>
            <DuRollingNumber value={NAV_STYLE_IDS.length} />
          </DuBadge>
        </div>

        <fieldset
          ref={navGridEl}
          class={
            props.compact
              ? 'grid grid-cols-2 gap-2 sm:grid-cols-4'
              : 'grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7'
          }
          aria-label={tr('Select navigation layout', 'Seleccionar estilo de navegación')}
          style={{ border: 'none', padding: 0, margin: 0 }}
        >
          <For each={NAV_STYLE_IDS}>
            {(navId, idx) => {
              const active = () => devandNavStyle() === navId;
              const info = () => NAV_LABELS[navId];
              return (
                <DuTooltip text={lang() === 'es' ? info().descEs : info().descEn} class="w-full">
                  {(hintId) => (
                    <button
                      type="button"
                      {...({ interestfor: hintId } as Record<string, string>)}
                      data-nav-id={navId}
                      class={`nav-picker w-full ${active() ? 'active' : ''}`}
                      aria-pressed={active() ? 'true' : 'false'}
                      style={{
                        display: 'flex',
                        'flex-direction': 'column',
                        'align-items': 'stretch',
                        gap: '6px',
                        padding: '7px',
                        'min-inline-size': '0',
                      }}
                      onKeyDown={(e) => handleNavKeyDown(e, idx())}
                      onClick={() => handleSelectNav(navId)}
                    >
                      <NavLayoutWireframe styleId={navId} active={active()} />
                      <span class="flex items-center justify-between gap-1 px-0.5 min-w-0">
                        <span class="text-[11.5px] font-medium leading-tight truncate">
                          {lang() === 'es' ? info().es : info().en}
                        </span>
                        <Show when={active()}>
                          <span
                            class="inline-block h-1.5 w-1.5 rounded-full shrink-0"
                            style={{ background: 'var(--md-sys-color-primary)' }}
                            aria-hidden="true"
                          />
                        </Show>
                      </span>
                    </button>
                  )}
                </DuTooltip>
              );
            }}
          </For>
        </fieldset>
      </div>

      {/* 4. Motion Scale (--motion-scale) Magnetic Slider with 0% / 50% / 100% / 150% Detents */}
      <div class="content-box surface-container-low gap-10" style={{ padding: '12px 14px' }}>
        <div class="simple-container justify-between align-center wrap gap-12">
          <div class="flex items-center gap-2">
            <div class="title-small on-surface-text">{tr('Motion & Transitions', 'Animaciones y ritmo')}</div>
            <DuBadge tone={effectiveMotionPct() === 0 ? 'warning' : 'primary'} size="xs" mono>
              <DuRollingNumber value={effectiveMotionPct()} suffix="%" />
              <Show when={effectiveMotionPct() === 0}>
                <span class="ms-1 font-sans">· {tr('Reduced', 'Reducido')}</span>
              </Show>
            </DuBadge>
          </div>
          <DuSwitch
            checked={reducedMotionOverride()}
            onChange={handleReducedMotionToggle}
            label={tr('Reduce motion', 'Movimiento reducido')}
          />
        </div>

        <div class="grid grid-cols-1 items-end gap-3 sm:grid-cols-12">
          <div class="sm:col-span-7 flex flex-col gap-1">
            <DuMagneticSlider
              label={tr('Transition speed scale', 'Escala de velocidad')}
              min={0}
              max={1.5}
              step={0.05}
              snapPoints={MOTION_DETENTS}
              value={currentMotionValue()}
              formatValue={(v) => `${Math.round(v * 100)}%`}
              onChange={handleMotionScaleChange}
            />
            <div class="flex items-center justify-between px-0.5 text-[10.5px] font-mono tabular-nums">
              <For each={MOTION_DETENTS}>
                {(detent) => {
                  const isCurrent = () => Math.abs(currentMotionValue() - detent) < 0.04;
                  return (
                    <button
                      type="button"
                      class="border-0 bg-transparent p-0 cursor-pointer transition-colors"
                      style={{
                        color: isCurrent() ? 'var(--md-sys-color-primary)' : 'var(--md-sys-color-outline)',
                        'font-weight': isCurrent() ? '600' : '400',
                      }}
                      onClick={() => handleMotionScaleChange(detent)}
                    >
                      {Math.round(detent * 100)}%
                    </button>
                  );
                }}
              </For>
            </div>
          </div>
          <div class="flex sm:col-span-5 sm:justify-end">
            <DuPrettyChoice
              compact
              ariaLabel={tr('Motion scale detents', 'Puntos de escala de movimiento')}
              value={activeMotionDetentId()}
              onChange={(val) => handleMotionScaleChange(Number(val))}
              options={motionDetentOptions()}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
