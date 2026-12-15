import { useEffect, useRef } from 'react';

interface TargetLike { tagName?: string; type?: string; isContentEditable?: boolean }
interface KeyLike {
  key: string; ctrlKey: boolean; metaKey: boolean; altKey: boolean; shiftKey?: boolean;
  target: unknown; defaultPrevented?: boolean;
}

const NON_TEXT_INPUTS = new Set(['checkbox', 'radio', 'button', 'submit', 'reset', 'range', 'color', 'file']);

/** True when keystrokes on this element are typing (text inputs, textareas, selects, contenteditable). */
export function isTypingTarget(t: unknown): boolean {
  if (!t || typeof t !== 'object') return false;
  const el = t as TargetLike;
  if (el.isContentEditable) return true;
  const tag = (el.tagName ?? '').toUpperCase();
  if (tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (tag === 'INPUT') return !NON_TEXT_INPUTS.has((el.type ?? 'text').toLowerCase());
  return false;
}

/**
 * Normalised shortcut name for a keydown, or null when it must not trigger a shortcut: while typing in a
 * field (Escape excepted), when another handler already consumed it, or with modifiers (Ctrl/Cmd+Z → "mod+z").
 */
export function shortcutKey(e: KeyLike): string | null {
  if (e.defaultPrevented) return null;
  const key = e.key.toLowerCase();
  if (isTypingTarget(e.target) && key !== 'escape') return null;
  if (e.ctrlKey || e.metaKey) return !e.altKey && key === 'z' ? 'mod+z' : null;
  if (e.altKey) return null;
  return key;
}

/** "1"–"5" or "a"–"e" → option index, if within `count`. */
export function optionIndexFromKey(key: string, count: number): number | null {
  let i = -1;
  if (/^[1-9]$/.test(key)) i = Number(key) - 1;
  else if (/^[a-z]$/.test(key)) i = key.charCodeAt(0) - 97;
  return i >= 0 && i < Math.min(count, 5) ? i : null;
}

/**
 * Window keydown handler active while `enabled`. `handler` returns true when it used the key (the
 * event is then preventDefault-ed so nested handlers and the browser leave it alone).
 */
export function useShortcuts(enabled: boolean, handler: (key: string, e: KeyboardEvent) => boolean | void): void {
  const ref = useRef(handler);
  ref.current = handler;
  useEffect(() => {
    if (!enabled) return;
    const on = (e: KeyboardEvent) => {
      const k = shortcutKey(e);
      if (k === null) return;
      // Enter on a focused button activates that button; don't double-fire.
      if (k === 'enter' && (e.target as TargetLike | null)?.tagName === 'BUTTON') return;
      if (ref.current(k, e)) e.preventDefault();
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, [enabled]);
}
