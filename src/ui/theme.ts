import { useCallback, useEffect, useState } from 'react';

export type Theme = 'system' | 'light' | 'dark';
/** Own key: the theme is a device preference and deliberately not part of AppState (or of exported progress). */
export const THEME_KEY = 'ochem-final-trainer/theme';
export const THEMES: Theme[] = ['system', 'light', 'dark'];
export const THEME_LABEL: Record<Theme, string> = { system: 'System', light: 'Light', dark: 'Dark' };

export const isTheme = (x: unknown): x is Theme => x === 'system' || x === 'light' || x === 'dark';

function ls(): Storage | null {
  try { return (globalThis as { localStorage?: Storage }).localStorage ?? null; } catch { return null; }
}

/** Stored choice; anything missing or unrecognised → 'system'. Never throws. */
export function loadTheme(): Theme {
  try { const v = ls()?.getItem(THEME_KEY); return isTheme(v) ? v : 'system'; } catch { return 'system'; }
}
export function saveTheme(t: Theme): void {
  try { ls()?.setItem(THEME_KEY, t); } catch { /* private mode: ignore */ }
}

/** The concrete palette for a choice. `systemDark` = prefers-color-scheme: dark. */
export const resolveTheme = (t: Theme, systemDark: boolean): 'light' | 'dark' => (t === 'system' ? (systemDark ? 'dark' : 'light') : t);

const systemDark = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-color-scheme: dark)').matches;

/** Writes data-theme (the resolved palette) and data-theme-choice on <html>. The inline script in index.html does the same pre-paint. */
export function applyTheme(t: Theme): void {
  const root = document.documentElement;
  root.dataset.theme = resolveTheme(t, systemDark());
  root.dataset.themeChoice = t;
}

export function useTheme(): [Theme, (t: Theme) => void] {
  const [theme, setThemeState] = useState<Theme>(loadTheme);
  useEffect(() => {
    applyTheme(theme);
    if (theme !== 'system') return;
    const m = window.matchMedia('(prefers-color-scheme: dark)');
    const on = () => applyTheme('system');
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, [theme]);
  const setTheme = useCallback((t: Theme) => { saveTheme(t); setThemeState(t); }, []);
  return [theme, setTheme];
}
