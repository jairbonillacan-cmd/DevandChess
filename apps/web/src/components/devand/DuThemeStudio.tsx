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
  setReducedMotionOverride,
  showToast,
  switchLanguage,
  updateProfile,
} from '../../store/appStore';
import { DuPrettyChoice, DuSwitch } from './DevandPrimitives';

export interface DuThemeStudioProps {
  compact?: boolean;
}

const ORDERED_THEMES = THEME_META_LIST;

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

  const motionPresets = createMemo<ReadonlyArray<{ id: string; label: string; value: number }>>(() => [
    { id: '0.6', label: tr('Snappy 0.6×', 'Ágil 0.6×'), value: 0.6 },
    { id: '1', label: tr('Natural 1×', 'Natural 1×'), value: 1 },
    { id: '1.75', label: tr('Smooth 1.75×', 'Suave 1.75×'), value: 1.75 },
    { id: '2.5', label: tr('Slow 2.5×', 'Lento 2.5×'), value: 2.5 },
  ]);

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
    <div class="simple-container direction-column gap-12">
      {/* 1. Language, Notation & Appearance */}
      <div class="content-box surface-container-low gap-12" style={{ padding: '14px' }}>
        <div class="simple-container justify-between align-center wrap gap-12">
          <div>
            <div class="title-small on-surface-text">{tr('Interface Language', 'Idioma de la interfaz')}</div>
            <div class="body-small outline-text">
              {tr('Applies across all screens immediately.', 'Se aplica al instante en toda la aplicación.')}
            </div>
          </div>
          <DuPrettyChoice
            options={langOptions()}
            value={lang()}
            onChange={(next) => void switchLanguage(next)}
            ariaLabel={tr('Interface language', 'Idioma de la interfaz')}
          />
        </div>

        <div
          class="simple-container justify-between align-center wrap gap-12 pt-3"
          style={{ 'border-block-start': '1px solid var(--border-hairline)' }}
        >
          <div>
            <div class="title-small on-surface-text">{tr('Piece Notation', 'Notación de piezas')}</div>
            <div class="body-small outline-text">
              {tr('International (KQRBN) or Spanish (RDTAC).', 'Internacional (KQRBN) o español (RDTAC).')}
            </div>
          </div>
          <DuPrettyChoice
            options={notationOptions()}
            value={profile()?.notation ?? 'en'}
            onChange={(next) => void updateProfile({ notation: next })}
            ariaLabel={tr('Chess move notation', 'Notación algebraica')}
          />
        </div>

        <div
          class="simple-container justify-between align-center wrap gap-12 pt-3"
          style={{ 'border-block-start': '1px solid var(--border-hairline)' }}
        >
          <div>
            <div class="title-small on-surface-text">{tr('Appearance', 'Apariencia')}</div>
            <div class="body-small outline-text">
              {activeThemeObj().label} ·{' '}
              {resolvedScheme() === 'dark' ? tr('Dark', 'Oscuro') : tr('Light', 'Claro')}
            </div>
          </div>
          <DuPrettyChoice
            options={schemeOptions()}
            value={devandScheme()}
            onChange={handleSelectScheme}
            ariaLabel={tr('Color appearance', 'Esquema de color')}
          />
        </div>
      </div>

      {/* 2. 19 Curated Palettes — clean swatch grid without duplicate pill row */}
      <div class="content-box surface-container-low gap-12" style={{ padding: '14px' }}>
        <div class="simple-container justify-between align-center gap-8">
          <div class="title-small on-surface-text">{tr('Color Palettes', 'Paletas de color')}</div>
          <span class="body-small outline-text tabular-nums shrink-0">{activeThemeObj().label} · 19</span>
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
      <div class="content-box surface-container-low gap-10" style={{ padding: '14px' }}>
        <div class="simple-container justify-between align-center gap-8">
          <div class="title-small on-surface-text">{tr('Navigation Layout', 'Estilo de navegación')}</div>
          <span class="body-small outline-text tabular-nums shrink-0">7</span>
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

        <Show when={!props.compact}>
          <div class="body-small outline-text">
            {lang() === 'es' ? NAV_LABELS[devandNavStyle()].descEs : NAV_LABELS[devandNavStyle()].descEn}
          </div>
        </Show>
      </div>

      {/* 4. Motion Speed & Reduced Motion */}
      <div class="content-box surface-container-low gap-10" style={{ padding: '14px' }}>
        <div class="simple-container justify-between align-center wrap gap-12">
          <div class="title-small on-surface-text">{tr('Motion & Transitions', 'Animaciones y ritmo')}</div>
          <DuSwitch
            checked={reducedMotionOverride()}
            onChange={(checked) => setReducedMotionOverride(checked)}
            label={tr('Reduce motion', 'Movimiento reducido')}
          />
        </div>

        <div class="simple-container wrap gap-1.5">
          <For each={motionPresets()}>
            {(p) => (
              <button
                type="button"
                class="dc-filter-pill"
                aria-pressed={Math.abs(motionScale() - p.value) < 0.05 ? 'true' : 'false'}
                onClick={() => setMotionScaleValue(p.value)}
              >
                {p.label}
              </button>
            )}
          </For>
        </div>
      </div>
    </div>
  );
}
