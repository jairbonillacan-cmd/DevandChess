import type { AppLanguage } from '@escaque/shared';
import type { ColorScheme, NavStyleId, ThemeId } from 'devand-ui';
import { createMemo, For, Show } from 'solid-js';
import { NAV_STYLE_IDS, THEME_META_LIST } from '../../lib/devandRuntime';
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
import { DuBadge, DuMagneticSlider, DuPrettyChoice, DuRollingNumber, DuSwitch } from './DevandPrimitives';

export interface DuThemeStudioProps {
  compact?: boolean;
}

const ORDERED_THEMES = THEME_META_LIST;
const MOTION_SNAPS = [0.6, 1, 1.5, 2, 2.5] as const;

const NAV_LABELS: Record<NavStyleId, { en: string; es: string; descEn: string; descEs: string }> = {
  'style-1': {
    en: 'Classic',
    es: 'Clásica',
    descEn: 'Left sidebar with hairline divider.',
    descEs: 'Barra lateral clásica con separador fino.',
  },
  'style-2': {
    en: 'Pills',
    es: 'Píldoras',
    descEn: 'Minimal floating pill navigation.',
    descEs: 'Píldoras flotantes minimalistas.',
  },
  'style-3': {
    en: 'Bottom Dock',
    es: 'Dock inferior',
    descEn: 'Floating translucent bottom dock.',
    descEs: 'Dock translúcido en el borde inferior.',
  },
  'style-4': {
    en: 'Framed',
    es: 'Enmarcada',
    descEn: 'Sidebar paired with a framed canvas.',
    descEs: 'Barra lateral con vista principal enmarcada.',
  },
  'style-5': {
    en: 'Icon Rail',
    es: 'Carril de iconos',
    descEn: 'Compact 80px rail for maximum board space.',
    descEs: 'Carril compacto para dar máximo espacio al tablero.',
  },
  'style-6': {
    en: 'Soft Tint',
    es: 'Tinte suave',
    descEn: 'Sidebar with subtle active tint.',
    descEs: 'Barra lateral con tinte suave en la vista activa.',
  },
  'style-7': {
    en: 'Editorial',
    es: 'Editorial',
    descEn: 'Typographic sidebar with smooth hover scale.',
    descEs: 'Navegación tipográfica con escala suave.',
  },
};

export function DuThemeStudio(props: DuThemeStudioProps) {
  const activeThemeObj = () => ORDERED_THEMES.find((t) => t.id === devandTheme()) ?? ORDERED_THEMES[0];

  const schemeOptions = createMemo<ReadonlyArray<{ id: ColorScheme; label: string }>>(() => [
    { id: 'dark', label: tr('Dark', 'Oscuro') },
    { id: 'light', label: tr('Light', 'Claro') },
    { id: 'system', label: tr('System', 'Sistema') },
  ]);

  const langOptions = createMemo<ReadonlyArray<{ id: AppLanguage; label: string }>>(() => [
    { id: 'en', label: 'English' },
    { id: 'es', label: 'Español' },
  ]);

  const notationOptions = createMemo<ReadonlyArray<{ id: 'en' | 'es'; label: string }>>(() => [
    { id: 'en', label: 'K Q R B N' },
    { id: 'es', label: 'R D T A C' },
  ]);

  const motionPresetOptions = createMemo<ReadonlyArray<{ id: string; label: string }>>(() => [
    { id: '0.6', label: tr('Snappy', 'Ágil') },
    { id: '1', label: tr('Natural', 'Natural') },
    { id: '1.5', label: tr('Smooth', 'Suave') },
    { id: '2.5', label: tr('Slow', 'Lento') },
  ]);

  const activeMotionPresetId = () => {
    const cur = motionScale();
    if (Math.abs(cur - 0.6) < 0.06) return '0.6';
    if (Math.abs(cur - 1) < 0.06) return '1';
    if (Math.abs(cur - 1.5) < 0.06) return '1.5';
    if (Math.abs(cur - 2.5) < 0.06) return '2.5';
    return '';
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

  return (
    <div class="simple-container direction-column gap-10">
      {/* 1. Compact 3-Column Preferences Strip (Language · Notation · Appearance) */}
      <div class="content-box surface-container-low" style={{ padding: '12px 14px', gap: '0' }}>
        <div class={props.compact ? 'grid grid-cols-1 gap-3' : 'grid grid-cols-1 gap-3 md:grid-cols-3'}>
          <div class="flex flex-col gap-1.5">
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
                ? 'flex flex-col gap-1.5 pt-2.5'
                : 'flex flex-col gap-1.5 pt-2.5 md:border-s md:border-[var(--border-subtle)] md:ps-3 md:pt-0'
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
                ? 'flex flex-col gap-1.5 pt-2.5'
                : 'flex flex-col gap-1.5 pt-2.5 md:border-s md:border-[var(--border-subtle)] md:ps-3 md:pt-0'
            }
            style={props.compact ? { 'border-block-start': '1px solid var(--border-subtle)' } : undefined}
          >
            <div class="flex items-baseline justify-between gap-2">
              <span class="label-large on-surface-text">{tr('Appearance', 'Apariencia')}</span>
              <span class="body-small outline-text">
                {activeThemeObj().label} ·{' '}
                {resolvedScheme() === 'dark' ? tr('Dark', 'Oscuro') : tr('Light', 'Claro')}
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

      {/* 2. 19 Curated Palettes — matte flat swatches with active indicator */}
      <div class="content-box surface-container-low gap-10" style={{ padding: '12px 14px' }}>
        <div class="simple-container justify-between align-center gap-8">
          <div class="flex items-center gap-2 min-w-0">
            <div class="title-small on-surface-text shrink-0">{tr('Color Palettes', 'Paletas de color')}</div>
            <DuBadge tone="neutral" size="xs" class="truncate">
              <span class="inline-flex items-center gap-1.5">
                <span
                  class="inline-block h-2 w-2 rounded-full shrink-0"
                  style={{ background: activeThemeObj().swatch }}
                  aria-hidden="true"
                />
                <span>{activeThemeObj().label}</span>
              </span>
            </DuBadge>
          </div>
          <DuBadge tone="neutral" size="xs" mono>
            <DuRollingNumber value={ORDERED_THEMES.length} />
          </DuBadge>
        </div>

        <fieldset
          class={`theme-picker-grid ${props.compact ? 'theme-picker-grid--compact' : ''}`}
          aria-label={tr('Select app color palette', 'Seleccionar paleta de color')}
          style={{ border: 'none', padding: 0, margin: 0 }}
        >
          <For each={ORDERED_THEMES}>
            {(t) => {
              const isSelected = () => devandTheme() === t.id;
              return (
                <button
                  type="button"
                  class={`color-ball ${isSelected() ? 'active' : ''}`}
                  aria-label={`${tr('Theme', 'Tema')} ${t.label}`}
                  aria-pressed={isSelected() ? 'true' : 'false'}
                  title={t.label}
                  style={{ background: t.swatch }}
                  onClick={() => handleSelectTheme(t.id)}
                >
                  <span class="color-ball__dot-check" aria-hidden="true" />
                </button>
              );
            }}
          </For>
        </fieldset>
      </div>

      {/* 3. 7 Navigation Layouts */}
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
          class="simple-container wrap gap-8"
          aria-label={tr('Select navigation layout', 'Seleccionar estilo de navegación')}
          style={{ border: 'none', padding: 0, margin: 0 }}
        >
          <For each={NAV_STYLE_IDS}>
            {(navId) => {
              const active = () => devandNavStyle() === navId;
              const info = () => NAV_LABELS[navId];
              return (
                <button
                  type="button"
                  class={`nav-picker ${active() ? 'active' : ''}`}
                  aria-pressed={active() ? 'true' : 'false'}
                  title={lang() === 'es' ? info().descEs : info().descEn}
                  onClick={() => handleSelectNav(navId)}
                >
                  <span>{lang() === 'es' ? info().es : info().en}</span>
                </button>
              );
            }}
          </For>
        </fieldset>
      </div>

      {/* 4. Motion Scale & Reduced Motion */}
      <div class="content-box surface-container-low gap-10" style={{ padding: '12px 14px' }}>
        <div class="simple-container justify-between align-center wrap gap-12">
          <div class="flex items-center gap-2">
            <div class="title-small on-surface-text">{tr('Motion & Transitions', 'Animaciones y ritmo')}</div>
            <DuBadge tone={reducedMotionOverride() ? 'warning' : 'primary'} size="xs" mono>
              <Show when={!reducedMotionOverride()} fallback={<span>{tr('Reduced', 'Reducido')}</span>}>
                <DuRollingNumber value={Math.round(motionScale() * 100)} suffix="%" />
              </Show>
            </DuBadge>
          </div>
          <DuSwitch
            checked={reducedMotionOverride()}
            onChange={(checked) => setReducedMotionOverride(checked)}
            label={tr('Reduce motion', 'Movimiento reducido')}
          />
        </div>

        <div class="grid grid-cols-1 items-center gap-3 sm:grid-cols-12">
          <div class="sm:col-span-6">
            <DuMagneticSlider
              label={tr('Transition speed scale', 'Escala de velocidad')}
              min={0.5}
              max={2.5}
              step={0.05}
              snapPoints={MOTION_SNAPS}
              value={motionScale()}
              formatValue={(v) => `${v.toFixed(2).replace(/\.?0+$/, '')}×`}
              disabled={reducedMotionOverride()}
              onChange={(v) => setMotionScaleValue(v)}
            />
          </div>
          <div class="flex sm:col-span-6 sm:justify-end">
            <DuPrettyChoice
              compact
              disabled={reducedMotionOverride()}
              ariaLabel={tr('Motion speed presets', 'Velocidad de animaciones')}
              value={activeMotionPresetId()}
              onChange={(val) => setMotionScaleValue(Number(val))}
              options={motionPresetOptions()}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
