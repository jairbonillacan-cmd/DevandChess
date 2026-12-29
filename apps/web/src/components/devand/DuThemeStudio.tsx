import { type ColorScheme, NAV_STYLES, type NavStyleId, THEMES, type ThemeId } from 'devand-ui';
import { For, Show } from 'solid-js';
import {
  devandNavStyle,
  devandScheme,
  devandTheme,
  motionScale,
  reducedMotionOverride,
  resolvedScheme,
  setDevandNavStyle,
  setDevandScheme,
  setDevandTheme,
  setMotionScaleValue,
  setReducedMotionOverride,
  showToast,
  updateProfile,
} from '../../store/appStore';
import { DuPrettyChoice, DuSwitch } from './DevandPrimitives';

export interface DuThemeStudioProps {
  compact?: boolean;
}

const ORDERED_THEMES = [...THEMES].sort((a, b) => a.order - b.order);

const SCHEME_OPTIONS: ReadonlyArray<{ id: ColorScheme; label: string }> = [
  { id: 'dark', label: 'Oscuro' },
  { id: 'light', label: 'Claro' },
  { id: 'system', label: 'Sistema' },
];

const MOTION_PRESETS: ReadonlyArray<{ id: string; label: string; value: number }> = [
  { id: '0.6', label: 'Rápido 0.6×', value: 0.6 },
  { id: '1', label: 'Real 1×', value: 1 },
  { id: '1.75', label: 'Cinemático 1.75×', value: 1.75 },
  { id: '2.5', label: 'Inspección 2.5×', value: 2.5 },
];

export function DuThemeStudio(props: DuThemeStudioProps) {
  const activeThemeObj = () => ORDERED_THEMES.find((t) => t.id === devandTheme()) ?? ORDERED_THEMES[0];

  const handleSelectTheme = (id: ThemeId) => {
    setDevandTheme(id, true);
    const meta = ORDERED_THEMES.find((t) => t.id === id);
    showToast(`Tema devand-ui: ${meta?.label ?? id}`, 'info', { duration: 2200 });
  };

  const handleSelectScheme = (scheme: ColorScheme) => {
    setDevandScheme(scheme, true);
    if (scheme === 'dark' || scheme === 'light') {
      void updateProfile({ uiTheme: scheme });
    }
  };

  const handleSelectNav = (id: NavStyleId) => {
    setDevandNavStyle(id);
    const meta = NAV_STYLES.find((n) => n.id === id);
    showToast(`Navegación: ${meta?.label ?? id} (${id})`, 'info', { duration: 2200 });
  };

  return (
    <div class="simple-container direction-column gap-16">
      {/* 1. Esquema Claro / Oscuro / Sistema */}
      <div class="content-box surface-container-low border-radius-24 padding-16 gap-12">
        <div class="simple-container justify-between align-center wrap gap-8">
          <div>
            <div class="title-small on-surface-text">Esquema de color (light-dark)</div>
            <div class="body-small outline-text">
              Activo: <strong>{activeThemeObj().label}</strong> ·{' '}
              {resolvedScheme() === 'dark' ? 'Modo oscuro' : 'Modo claro'}
            </div>
          </div>
          <DuPrettyChoice
            options={SCHEME_OPTIONS}
            value={devandScheme()}
            onChange={handleSelectScheme}
            ariaLabel="Esquema de color devand-ui"
          />
        </div>
      </div>

      {/* 2. Los 19 Temas Curados (.theme-picker-grid + .color-ball) */}
      <div class="content-box surface-container-low border-radius-24 padding-16 gap-12">
        <div class="simple-container justify-between align-center gap-8">
          <div>
            <div class="title-small on-surface-text">19 Paletas curadas devand-ui</div>
            <div class="body-small outline-text">
              Cada paleta adapta superficies tonales M3 en Claro y Oscuro con View Transitions.
            </div>
          </div>
          <span class="du-badge shrink-0" style={{ 'white-space': 'nowrap' }}>
            19 × 2
          </span>
        </div>

        <fieldset
          class="theme-picker-grid"
          aria-label="Selector de 19 temas devand-ui"
          style={{ border: 'none', padding: 0, margin: 0 }}
        >
          <For each={ORDERED_THEMES}>
            {(t) => {
              const isSelected = () => devandTheme() === t.id;
              return (
                <button
                  type="button"
                  class={`color-ball ${isSelected() ? 'active' : ''}`}
                  aria-label={`Tema ${t.label}`}
                  aria-pressed={isSelected() ? 'true' : 'false'}
                  title={`${t.label} (${t.id})`}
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

      {/* 3. Los 7 Estilos de Navegación :has() (.nav-picker) */}
      <div class="content-box surface-container-low border-radius-24 padding-16 gap-12">
        <div class="simple-container justify-between align-center gap-8">
          <div>
            <div class="title-small on-surface-text">7 Estilos de Navegación (:has())</div>
            <div class="body-small outline-text">
              Cambia la arquitectura completa del shell en vivo con View Transition.
            </div>
          </div>
          <span class="du-badge shrink-0" style={{ 'white-space': 'nowrap' }}>
            {devandNavStyle()}
          </span>
        </div>

        <fieldset
          class="simple-container wrap gap-8"
          aria-label="Selector de estilo de navegación"
          style={{ border: 'none', padding: 0, margin: 0 }}
        >
          <For each={NAV_STYLES}>
            {(nav) => {
              const active = () => devandNavStyle() === nav.id;
              return (
                <button
                  type="button"
                  class={`nav-picker ${active() ? 'active' : ''}`}
                  aria-pressed={active() ? 'true' : 'false'}
                  title={nav.desc}
                  onClick={() => handleSelectNav(nav.id)}
                >
                  <span>{nav.label}</span>
                  <span class="body-small outline-text" style={{ 'white-space': 'nowrap' }}>
                    {nav.id}
                  </span>
                </button>
              );
            }}
          </For>
        </fieldset>

        <Show when={!props.compact}>
          <div class="body-small on-surface-variant-text">
            {NAV_STYLES.find((n) => n.id === devandNavStyle())?.desc}
          </div>
        </Show>
      </div>

      {/* 4. Velocidad de Física y Reduced Motion (--motion-scale) */}
      <div class="content-box surface-container-low border-radius-24 padding-16 gap-12">
        <div class="simple-container justify-between align-center wrap gap-12">
          <div>
            <div class="title-small on-surface-text">Motor de Física (--motion-scale)</div>
            <div class="body-small outline-text">
              Ajusta resortes, transiciones y respeta <code>prefers-reduced-motion</code>.
            </div>
          </div>
          <DuSwitch
            checked={reducedMotionOverride()}
            onChange={(checked) => setReducedMotionOverride(checked)}
            label="Movimiento reducido"
          />
        </div>

        <div class="simple-container wrap gap-8">
          <For each={MOTION_PRESETS}>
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
