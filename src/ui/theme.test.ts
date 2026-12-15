import { beforeEach, describe, expect, it } from 'vitest';
import { THEME_KEY, loadTheme, resolveTheme, saveTheme } from './theme';
import { STORAGE_KEY } from '../modes/store';

let data: Record<string, string>;
beforeEach(() => {
  data = {};
  (globalThis as unknown as { localStorage: unknown }).localStorage = { getItem: (k: string) => data[k] ?? null, setItem: (k: string, v: string) => { data[k] = v; } };
});

describe('theme', () => {
  it('defaults to system and ignores junk', () => {
    expect(loadTheme()).toBe('system');
    data[THEME_KEY] = 'purple';
    expect(loadTheme()).toBe('system');
  });
  it('persists under its own key, not the AppState key', () => {
    saveTheme('dark');
    expect(loadTheme()).toBe('dark');
    expect(THEME_KEY).not.toBe(STORAGE_KEY);
    expect(data[STORAGE_KEY]).toBeUndefined();
  });
  it('resolves system from the OS preference', () => {
    expect(resolveTheme('system', true)).toBe('dark');
    expect(resolveTheme('system', false)).toBe('light');
    expect(resolveTheme('light', true)).toBe('light');
    expect(resolveTheme('dark', false)).toBe('dark');
  });
});
