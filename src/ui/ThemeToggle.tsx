import { THEMES, THEME_LABEL, type Theme } from './theme';

/** One compact button that cycles System, Light, Dark (icon only on desktop, icon + label on phones). */
export function ThemeCycle({ theme, onChange }: { theme: Theme; onChange: (t: Theme) => void }) {
  const next = THEMES[(THEMES.indexOf(theme) + 1) % THEMES.length];
  return (
    <button type="button" className="btn btn-ghost theme-cycle" onClick={() => onChange(next)}
      aria-label={`Colour theme: ${THEME_LABEL[theme]}. Switch to ${THEME_LABEL[next]}.`}>
      <span aria-hidden="true">{theme === 'dark' ? '☾' : theme === 'light' ? '☀' : '◐'}</span>
      <span className="theme-cycle-label" aria-hidden="true">{THEME_LABEL[theme]}</span>
    </button>
  );
}
