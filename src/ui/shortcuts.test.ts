import { describe, expect, it } from 'vitest';
import { isTypingTarget, shortcutKey, optionIndexFromKey, defersToNative, confirmGate, focusOriginTracker } from './shortcuts';

const el = (tagName: string, extra: Record<string, unknown> = {}) => ({ tagName, isContentEditable: false, ...extra });

describe('isTypingTarget', () => {
  it('is true for text fields, selects and contenteditable', () => {
    expect(isTypingTarget(el('INPUT', { type: 'text' }))).toBe(true);
    expect(isTypingTarget(el('INPUT', { type: 'number' }))).toBe(true);
    expect(isTypingTarget(el('TEXTAREA'))).toBe(true);
    expect(isTypingTarget(el('SELECT'))).toBe(true);
    expect(isTypingTarget(el('DIV', { isContentEditable: true }))).toBe(true);
  });
  it('is false for buttons, checkboxes, body and null', () => {
    expect(isTypingTarget(el('BUTTON'))).toBe(false);
    expect(isTypingTarget(el('INPUT', { type: 'checkbox' }))).toBe(false);
    expect(isTypingTarget(el('BODY'))).toBe(false);
    expect(isTypingTarget(null)).toBe(false);
  });
});

const ev = (key: string, mods: Partial<{ ctrlKey: boolean; metaKey: boolean; altKey: boolean; shiftKey: boolean }> = {}, target: unknown = el('BODY')) =>
  ({ key, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, target, defaultPrevented: false, ...mods });

describe('shortcutKey', () => {
  it('normalises plain keys to lower case', () => {
    expect(shortcutKey(ev('R'))).toBe('r');
    expect(shortcutKey(ev('ArrowLeft'))).toBe('arrowleft');
    expect(shortcutKey(ev('Enter'))).toBe('enter');
    expect(shortcutKey(ev('?', { shiftKey: true }))).toBe('?');
  });
  it('maps Ctrl/Cmd+Z to "mod+z" and ignores other modified keys', () => {
    expect(shortcutKey(ev('z', { ctrlKey: true }))).toBe('mod+z');
    expect(shortcutKey(ev('z', { metaKey: true }))).toBe('mod+z');
    expect(shortcutKey(ev('r', { ctrlKey: true }))).toBeNull();
    expect(shortcutKey(ev('ArrowLeft', { altKey: true }))).toBeNull();
  });
  it('never fires while typing', () => {
    expect(shortcutKey(ev('r', {}, el('INPUT', { type: 'text' })))).toBeNull();
    expect(shortcutKey(ev('Enter', {}, el('TEXTAREA')))).toBeNull();
    expect(shortcutKey(ev('1', {}, el('SELECT')))).toBeNull();
  });
  it('ignores events another handler already consumed', () => {
    expect(shortcutKey({ ...ev('r'), defaultPrevented: true })).toBeNull();
  });
  it('lets Escape through even in a text field', () => {
    expect(shortcutKey(ev('Escape', {}, el('INPUT', { type: 'text' })))).toBe('escape');
  });
});

describe('optionIndexFromKey', () => {
  it('maps 1–5 and a–e to 0–4 within the option count', () => {
    expect(optionIndexFromKey('1', 4)).toBe(0);
    expect(optionIndexFromKey('4', 4)).toBe(3);
    expect(optionIndexFromKey('5', 4)).toBeNull();
    expect(optionIndexFromKey('a', 5)).toBe(0);
    expect(optionIndexFromKey('e', 5)).toBe(4);
    expect(optionIndexFromKey('f', 6)).toBeNull();
    expect(optionIndexFromKey('0', 4)).toBeNull();
    expect(optionIndexFromKey('enter', 4)).toBeNull();
  });
});

describe('defersToNative', () => {
  it('leaves Enter to a button, link or summary that was focused by keyboard', () => {
    expect(defersToNative('enter', el('BUTTON'), true)).toBe(true);
    expect(defersToNative('enter', el('A'), true)).toBe(true);
    expect(defersToNative('enter', el('SUMMARY'), true)).toBe(true);
  });
  it('runs the shortcut when the element only has focus from a mouse click', () => {
    expect(defersToNative('enter', el('BUTTON'), false)).toBe(false);
    expect(defersToNative('enter', el('A'), false)).toBe(false);
  });
  it('only concerns Enter on those elements', () => {
    expect(defersToNative('h', el('BUTTON'), true)).toBe(false);
    expect(defersToNative('enter', el('DIV'), true)).toBe(false);
    expect(defersToNative('enter', el('BODY'), true)).toBe(false);
    expect(defersToNative('enter', null, true)).toBe(false);
  });
});

describe('focusOriginTracker', () => {
  it('marks focus after a pointerdown as pointer focus', () => {
    const t = focusOriginTracker();
    t.pointerdown(); t.focusin();
    expect(t.keyboardFocused()).toBe(false);
  });
  it('marks Tab / programmatic focus as keyboard focus', () => {
    const t = focusOriginTracker();
    t.focusin();
    expect(t.keyboardFocused()).toBe(true);
    t.pointerdown(); t.focusin();
    t.keydown(); t.focusin();      // Tab to the next control
    expect(t.keyboardFocused()).toBe(true);
  });
  it('a pointerdown on something unfocusable, then Tab, is still keyboard focus', () => {
    const t = focusOriginTracker();
    t.pointerdown(); t.keydown(); t.focusin();
    expect(t.keyboardFocused()).toBe(true);
  });
});

describe('confirmGate', () => {
  it('lets the action through immediately when nothing would be lost', () => {
    const g = confirmGate(3000);
    expect(g('r', false, 0)).toBe('go');
  });
  it('blocks the first press with unsaved work and allows a repeat of the same key within the window', () => {
    const g = confirmGate(3000);
    expect(g('r', true, 1000)).toBe('warn');
    expect(g('r', true, 2500)).toBe('go');
    expect(g('r', true, 2600)).toBe('warn');   // a fresh confirmation is needed after it went through
  });
  it('needs the same key again, and expires', () => {
    const g = confirmGate(3000);
    expect(g('arrowright', true, 0)).toBe('warn');
    expect(g('r', true, 100)).toBe('warn');
    expect(g('r', true, 5000)).toBe('warn');
    expect(g('r', true, 5100)).toBe('go');
  });
});
