import type { AppLanguage } from '@escaque/shared';
import { type ColorScheme, NAV_STYLES, type NavStyleId, THEMES, type ThemeId } from 'devand-ui';
import { createMemo, For, Show } from 'solid-js';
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

const ORDERED_THEMES = [...THEMES].sort((a, b) => a.order - b.order);

const NAV_LABELS: Record<NavStyleId, { en: string; es: string; descEn: string; descEs: string }> = {
  'style-1': {
    en: 'Classic',
    es: 'Clásica',
    descEn: 'Clean left sidebar with subtle hairline border.',
    descEs: 'Barra lateral clásica con separador fino.',
  },
  'style-2': {
    en: 'Pills',
    es: 'Píldoras',
    descEn: 'Minimal floating pill links with generous breathing room.',
    descEs: 'Píldoras flotantes minimalistas sin iconos.',
  },
  'style-3': {
    en: 'Bottom Dock',
    es: 'Dock inferior',
    descEn: 'Floating translucent dock along the bottom edge.',
    descEs: 'Dock translúcido flotante en el borde inferior.',
  },
  'style-4': {
    en: 'Framed',
    es: 'Enmarcada',
    descEn: 'Airy sidebar paired with a softly framed main canvas.',
    descEs: 'Barra lateral aireada con vista principal enmarcada.',
  },
  'style-5': {
    en: 'Icon Rail',
    es: 'Carril de iconos',
    descEn: 'Compact 80px icon rail that gives maximum room to the board.',
    descEs: 'Carril compacto de iconos para dar más espacio al tablero.',
  },
  'style-6': {
    en: 'Soft Tint',
    es: 'Tinte suave',
    descEn: 'Sidebar with gentle accent tinting on the active view.',
    descEs: 'Barra lateral con tinte suave en la vista activa.',
  },
  'style-7': {
    en: 'Editorial',
    es: 'Editorial',
    descEn: 'Typographic sidebar with subtle hover magnification.',
    descEs: 'Navegación tipográfica con escala suave al pasar el cursor.',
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
      duration: 2000,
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
    showToast(tr(`Navigation: ${label}`, `Navegación: ${label}`), 'info', { duration: 2000 });
  };

  return (
    <div class="simple-container direction-column gap-16">
      {/* 1. Language & Chess Notation */}
      <div class="content-box surface-container-low border-radius-24 padding-16 gap-12">
        <div class="simple-container justify-between align-center wrap gap-12">
          <div>
            <div class="title-small on-surface-text">{tr('Interface Language', 'Idioma de la interfaz')}</div>
            <div class="body-small outline-text">
              {tr(
                'Switch immediately between English and Spanish.',
                'Cambia al instante entre inglés y español.'
              )}
            </div>
          </div>
          <DuPrettyChoice
            options={langOptions()}
            value={lang()}
            onChange={(next) => void switchLanguage(next)}
            ariaLabel={tr('Interface language', 'Idioma de la interfaz')}
          />
        </div>

        <div class="simple-container justify-between align-center wrap gap-12 pt-1">
          <div>
            <div class="title-small on-surface-text">{tr('Piece Notation', 'Notación de piezas')}</div>
            <div class="body-small outline-text">
              {tr(
                'International (K, Q, R, B, N) or Spanish algebraic (R, D, T, A, C).',
                'Internacional (K, Q, R, B, N) o algebraica en español (R, D, T, A, C).'
              )}
            </div>
          </div>
          <DuPrettyChoice
            options={notationOptions()}
            value={profile()?.notation ?? 'en'}
            onChange={(next) => void updateProfile({ notation: next })}
            ariaLabel={tr('Chess move notation', 'Notación algebraica')}
          />
        </div>
      </div>

      {/* 2. Light / Dark / System */}
      <div class="content-box surface-container-low border-radius-24 padding-16 gap-12">
        <div class="simple-container justify-between align-center wrap gap-8">
          <div>
            <div class="title-small on-surface-text">{tr('Appearance', 'Apariencia')}</div>
            <div class="body-small outline-text">
              {tr('Active:', 'Activo:')} <strong>{activeThemeObj().label}</strong> ·{' '}
              {resolvedScheme() === 'dark' ? tr('Dark mode', 'Modo oscuro') : tr('Light mode', 'Modo claro')}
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

      {/* 3. 19 Curated Palettes */}
      <div class="content-box surface-container-low border-radius-24 padding-16 gap-12">
        <div class="simple-container justify-between align-center gap-8">
          <div>
            <div class="title-small on-surface-text">{tr('Color Palettes', 'Paletas de color')}</div>
            <div class="body-small outline-text">
              {tr(
                '19 tuned palettes with light and dark surfaces.',
                '19 paletas calibradas para modo claro y oscuro.'
              )}
            </div>
          </div>
          <span class="body-small outline-text tabular-nums shrink-0">19</span>
        </div>

        <fieldset
          class="theme-picker-grid"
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

        <div class="simple-container wrap gap-4">
          <For each={ORDERED_THEMES}>
            {(t) => (
              <button
                type="button"
                onClick={() => handleSelectTheme(t.id)}
                class="style-2 playful"
                {...(devandTheme() === t.id ? { active: '' } : {})}
                style={{ 'font-size': '12px', padding: '5px 10px' }}
              >
                <span
                  style={{
                    display: 'inline-block',
                    'inline-size': '8px',
                    'block-size': '8px',
                    'border-radius': '50%',
                    background: t.swatch,
                    'box-shadow': '0 0 0 1.5px color-mix(in oklab, currentColor 55%, transparent)',
                  }}
                />
                <span>{t.label}</span>
              </button>
            )}
          </For>
        </div>
      </div>

      {/* 4. 7 Navigation Layouts */}
      <div class="content-box surface-container-low border-radius-24 padding-16 gap-12">
        <div class="simple-container justify-between align-center gap-8">
          <div>
            <div class="title-small on-surface-text">{tr('Navigation Layout', 'Estilo de navegación')}</div>
            <div class="body-small outline-text">
              {tr(
                'Choose how the sidebar or dock sits around your workspace.',
                'Elige cómo se organiza la barra lateral o el dock.'
              )}
            </div>
          </div>
          <span class="body-small outline-text tabular-nums shrink-0">7</span>
        </div>

        <fieldset
          class="simple-container wrap gap-8"
          aria-label={tr('Select navigation layout', 'Seleccionar estilo de navegación')}
          style={{ border: 'none', padding: 0, margin: 0 }}
        >
          <For each={NAV_STYLES}>
            {(nav) => {
              const active = () => devandNavStyle() === nav.id;
              const info = () => NAV_LABELS[nav.id];
              return (
                <button
                  type="button"
                  class={`nav-picker ${active() ? 'active' : ''}`}
                  aria-pressed={active() ? 'true' : 'false'}
                  title={lang() === 'es' ? info().descEs : info().descEn}
                  onClick={() => handleSelectNav(nav.id)}
                >
                  <span>{lang() === 'es' ? info().es : info().en}</span>
                </button>
              );
            }}
          </For>
        </fieldset>

        <Show when={!props.compact}>
          <div class="body-small on-surface-variant-text">
            {lang() === 'es' ? NAV_LABELS[devandNavStyle()].descEs : NAV_LABELS[devandNavStyle()].descEn}
          </div>
        </Show>
      </div>

      {/* 5. Motion Speed & Reduced Motion */}
      <div class="content-box surface-container-low border-radius-24 padding-16 gap-12">
        <div class="simple-container justify-between align-center wrap gap-12">
          <div>
            <div class="title-small on-surface-text">{tr('Motion & Transitions', 'Animaciones y ritmo')}</div>
            <div class="body-small outline-text">
              {tr(
                'Adjust interface transition speed or minimize motion.',
                'Ajusta la velocidad de las transiciones o reduce el movimiento.'
              )}
            </div>
          </div>
          <DuSwitch
            checked={reducedMotionOverride()}
            onChange={(checked) => setReducedMotionOverride(checked)}
            label={tr('Reduce motion', 'Movimiento reducido')}
          />
        </div>

        <div class="simple-container wrap gap-8">
          <For each={motionPresets()}>
            {(p) => (
              <button
                type="button"
                class="style-7 slim rounded anim-ripple"
                {...(Math.abs(motionScale() - p.value) < 0.05 ? { active: '' } : {})}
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
