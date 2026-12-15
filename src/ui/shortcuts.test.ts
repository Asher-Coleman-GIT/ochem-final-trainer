import { describe, expect, it } from 'vitest';
import { isTypingTarget, shortcutKey, optionIndexFromKey } from './shortcuts';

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
