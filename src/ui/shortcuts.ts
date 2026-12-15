import { useEffect, useRef } from 'react';

interface TargetLike { tagName?: string; type?: string; isContentEditable?: boolean; matches?: (sel: string) => boolean }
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

const NATIVE_ENTER = new Set(['BUTTON', 'A', 'SUMMARY']);

/**
 * Enter on a button / link / summary the user reached by keyboard keeps its native meaning. After a
 * mouse click Chromium leaves the clicked button focused; Enter must then run the shortcut (e.g. Check
 * step), not re-click "Show next arrow". `keyboardFocused` comes from trackFocusOrigin(), not from
 * :focus-visible: Chromium turns :focus-visible on as soon as a key is pressed, i.e. already during
 * the very keydown being decided here.
 */
export function defersToNative(key: string, t: unknown, keyboardFocused: boolean): boolean {
  if (key !== 'enter' || !keyboardFocused || !t || typeof t !== 'object') return false;
  return NATIVE_ENTER.has(((t as TargetLike).tagName ?? '').toUpperCase());
}

/**
 * Focus-origin tracker: a focus change that follows a pointerdown (with no key pressed in between)
 * came from the pointer; any other (Tab, programmatic) counts as keyboard. Pure state machine, so it
 * can be tested without a DOM; useShortcuts feeds it window events.
 */
export function focusOriginTracker() {
  let pointerPending = false;
  let keyboard = true;
  return {
    pointerdown() { pointerPending = true; },
    keydown() { pointerPending = false; },
    focusin() { keyboard = !pointerPending; pointerPending = false; },
    keyboardFocused: () => keyboard,
  };
}

const origin = focusOriginTracker();
let tracking = false;
function trackFocusOrigin() {
  if (tracking || typeof window === 'undefined') return;
  tracking = true;
  window.addEventListener('pointerdown', origin.pointerdown, true);
  window.addEventListener('focusin', origin.focusin, true);
  // Only Tab-like navigation resets the pointer flag; the keydown being decided must not.
  window.addEventListener('keydown', (e) => { if (e.key === 'Tab') origin.keydown(); }, true);
}

/**
 * "Press again to confirm" gate for shortcuts that would throw away unsubmitted work. Returns 'go' when
 * nothing would be lost or the same key was pressed again within `windowMs`; otherwise 'warn' (and arms).
 */
export function confirmGate(windowMs: number): (key: string, hasWork: boolean, now: number) => 'go' | 'warn' {
  let armed: { key: string; at: number } | null = null;
  return (key, hasWork, now) => {
    if (!hasWork) { armed = null; return 'go'; }
    if (armed && armed.key === key && now - armed.at <= windowMs) { armed = null; return 'go'; }
    armed = { key, at: now };
    return 'warn';
  };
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
    trackFocusOrigin();
    const on = (e: KeyboardEvent) => {
      const k = shortcutKey(e);
      if (k === null) return;
      if (defersToNative(k, e.target, origin.keyboardFocused())) return;
      if (ref.current(k, e)) e.preventDefault();
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, [enabled]);
}
