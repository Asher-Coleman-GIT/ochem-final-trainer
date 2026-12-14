import { describe, it, expect } from 'vitest';
import { parseLogK, toggleSign } from './logk';

describe('parseLogK', () => {
  it('parses plain signed decimals', () => {
    expect(parseLogK('3')).toBe(3);
    expect(parseLogK(' -2.5 ')).toBe(-2.5);
    expect(parseLogK('+4')).toBe(4);
    expect(parseLogK('.5')).toBe(0.5);
  });
  it('accepts the Unicode minus (U+2212) and en/em dashes that iOS keyboards / paste produce', () => {
    expect(parseLogK('−2')).toBe(-2);
    expect(parseLogK('–3.5')).toBe(-3.5);
    expect(parseLogK('—1')).toBe(-1);
  });
  it('accepts a decimal comma', () => {
    expect(parseLogK('-1,5')).toBe(-1.5);
  });
  it('rejects empty / non-numeric input', () => {
    expect(parseLogK('')).toBeNaN();
    expect(parseLogK('  ')).toBeNaN();
    expect(parseLogK('abc')).toBeNaN();
    expect(parseLogK('-')).toBeNaN();
    expect(parseLogK('1e400')).toBeNaN();
  });
});

describe('toggleSign', () => {
  it('flips the sign of the typed text', () => {
    expect(toggleSign('3')).toBe('-3');
    expect(toggleSign('-3')).toBe('3');
    expect(toggleSign('−3')).toBe('3');
    expect(toggleSign('+3')).toBe('-3');
    expect(toggleSign('')).toBe('-');
    expect(toggleSign('-')).toBe('');
  });
});
