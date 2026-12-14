/** Minus-like characters that phone keyboards and pasted text use instead of ASCII '-'. */
const MINUS = /^[−‒–—﹣－]/;

const normalize = (text: string) => text.trim().replace(MINUS, '-').replace(',', '.');

/** Parse a signed log K entry; NaN when empty or not a finite number. */
export function parseLogK(text: string): number {
  const t = normalize(text);
  if (!/^[+-]?(\d+\.?\d*|\.\d+)$/.test(t)) return NaN;
  const v = Number(t);
  return Number.isFinite(v) ? v : NaN;
}

/** Flip the sign of the typed text (the ± button: iOS decimal keypads have no minus key). */
export function toggleSign(text: string): string {
  const t = text.trim().replace(MINUS, '-');
  if (t.startsWith('-')) return t.slice(1);
  if (t.startsWith('+')) return `-${t.slice(1)}`;
  return `-${t}`;
}
