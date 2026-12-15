import { THEMES, THEME_LABEL, type Theme } from './theme';

/** Desktop: three-way segmented control in the rail. */
export function ThemeSwitch({ theme, onChange }: { theme: Theme; onChange: (t: Theme) => void }) {
  return (
    <div className="theme-switch">
      <span className="eyebrow" id="theme-h">Colour theme</span>
      <div className="seg" role="group" aria-labelledby="theme-h">
        {THEMES.map((t) => (
          <button key={t} type="button" aria-pressed={theme === t} onClick={() => onChange(t)}>{THEME_LABEL[t]}</button>
        ))}
      </div>
    </div>
  );
}

/** Phone top bar: one compact button that cycles System, Light, Dark. */
export function ThemeCycle({ theme, onChange }: { theme: Theme; onChange: (t: Theme) => void }) {
  const next = THEMES[(THEMES.indexOf(theme) + 1) % THEMES.length];
  return (
    <button type="button" className="btn btn-ghost theme-cycle" onClick={() => onChange(next)}
      aria-label={`Colour theme: ${THEME_LABEL[theme]}. Switch to ${THEME_LABEL[next]}.`}>
      <span aria-hidden="true">{theme === 'dark' ? '☾' : theme === 'light' ? '☀' : '◐'}</span>
      <span aria-hidden="true">{THEME_LABEL[theme]}</span>
    </button>
  );
}
