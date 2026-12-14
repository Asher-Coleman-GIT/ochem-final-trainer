/** Deterministic string hash (FNV-1a) -> 32-bit seed. */
function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

/** Pure, deterministic Fisher-Yates shuffle (mulberry32 PRNG seeded from `seed`). */
export function seededShuffle<T>(items: T[], seed: string): T[] {
  const a = items.slice();
  let t = hash(seed);
  const rnd = () => {
    t = (t + 0x6d2b79f5) >>> 0;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Seeded shuffle of rank items that is never already in the correct order (rotates by one if it is). */
export function shuffleRank<T extends { id: string }>(items: T[], correctOrder: string[], seed: string): T[] {
  const s = seededShuffle(items, seed);
  if (s.length > 1 && s.every((it, i) => it.id === correctOrder[i])) return [...s.slice(1), s[0]];
  return s;
}
