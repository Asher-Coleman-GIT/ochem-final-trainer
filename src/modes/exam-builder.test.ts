import { describe, expect, it } from 'vitest';
import { buildExam, comparePartOrder } from './exam-builder';
import type { Problem } from '../engine/types';

function mulberry(seed: number) {
  let t = seed >>> 0;
  return () => {
    t = (t + 0x6d2b79f5) >>> 0;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

const mk = (id: string, type: string, points: number, extra: Partial<Problem> = {}) =>
  ({ id, type, points, exam: 3, topic: ['t'], source: 'generated', explanation: '', difficulty: 1, prompt: '', ...extra }) as unknown as Problem;

function richPool(): Problem[] {
  const out: Problem[] = [];
  for (let i = 0; i < 20; i++) out.push(mk(`m${i}`, 'mechanism', 8 + (i % 5)));
  for (let i = 0; i < 30; i++) out.push(mk(`q${i}`, 'pick_product', 4 + (i % 4)));
  // multi-part groups mixing types
  for (let g = 0; g < 15; g++) {
    out.push(mk(`g${g}a`, 'pick_faster', 5, { group: `G${g}` }));
    out.push(mk(`g${g}b`, 'explain', 5, { group: `G${g}` }));
    if (g % 3 === 0) out.push(mk(`g${g}c`, 'mechanism', 10, { group: `G${g}` }));
  }
  return out;
}

const groupsOf = (ps: Problem[]) => new Set(ps.map((p) => p.group ?? p.id));
const mechPts = (ps: Problem[]) => ps.filter((p) => p.type === 'mechanism').reduce((s, p) => s + p.points, 0);

describe('buildExam', () => {
  it('small pool: returns all 3 problems (30 pts) plus a notice, without throwing', () => {
    const pool = [mk('a', 'mechanism', 10), mk('b', 'pick_product', 10), mk('c', 'rank', 10)];
    const ex = buildExam(pool, mulberry(1), {});
    expect(ex.problems.map((p) => p.id).sort()).toEqual(['a', 'b', 'c']);
    expect(ex.totalPoints).toBe(30);
    expect(ex.notice).toBeTruthy();
  });

  it('empty pool: empty exam with notice', () => {
    const ex = buildExam([], mulberry(1), {});
    expect(ex.problems).toEqual([]);
    expect(ex.totalPoints).toBe(0);
    expect(ex.notice).toBeTruthy();
  });

  it('rich pool: 100–150 pts, 5–8 groups, mechanism share in [0.25, 0.40], no notice (many seeds)', () => {
    const pool = richPool();
    for (let seed = 1; seed <= 25; seed++) {
      const ex = buildExam(pool, mulberry(seed), {});
      const total = ex.problems.reduce((s, p) => s + p.points, 0);
      expect(ex.totalPoints).toBe(total);
      expect(total).toBeGreaterThanOrEqual(100);
      expect(total).toBeLessThanOrEqual(150);
      const ng = groupsOf(ex.problems).size;
      expect(ng).toBeGreaterThanOrEqual(5);
      expect(ng).toBeLessThanOrEqual(8);
      const share = mechPts(ex.problems) / total;
      expect(share).toBeGreaterThanOrEqual(0.25);
      expect(share).toBeLessThanOrEqual(0.4);
      expect(ex.notice).toBeUndefined();
    }
  });

  it('keeps every part of a chosen group together', () => {
    const pool = richPool();
    const ex = buildExam(pool, mulberry(7), {});
    for (const g of groupsOf(ex.problems)) {
      const want = pool.filter((p) => (p.group ?? p.id) === g).map((p) => p.id).sort();
      const got = ex.problems.filter((p) => (p.group ?? p.id) === g).map((p) => p.id).sort();
      expect(got).toEqual(want);
    }
  });

  it('never includes flagged ids or unapproved needs_review items; approved needs_review is eligible', () => {
    const pool = richPool();
    const flags: Record<string, 'approved' | 'flagged'> = {};
    for (let i = 0; i < 10; i++) flags[`m${i}`] = 'flagged';
    flags['g0a'] = 'flagged';
    pool.push(mk('nr1', 'mechanism', 10, { needs_review: true }));
    pool.push(mk('nr2', 'mechanism', 10, { needs_review: true }));
    flags['nr2'] = 'approved';
    let sawApproved = false;
    for (let seed = 1; seed <= 40; seed++) {
      const ex = buildExam(pool, mulberry(seed), flags);
      const ids = ex.problems.map((p) => p.id);
      for (const id of Object.keys(flags).filter((k) => flags[k] === 'flagged')) expect(ids).not.toContain(id);
      expect(ids).not.toContain('nr1');
      if (ids.includes('nr2')) sawApproved = true;
    }
    expect(sawApproved).toBe(true);
  });

  it('is deterministic for a given rng seed', () => {
    const pool = richPool();
    const a = buildExam(pool, mulberry(3), {}).problems.map((p) => p.id);
    const b = buildExam(pool, mulberry(3), {}).problems.map((p) => p.id);
    expect(a).toEqual(b);
  });
});

describe('buildExam on the real content bank', () => {
  it('builds a full exam (no notice) from content/*.json for several seeds', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const dir = path.resolve(__dirname, '../../content');
    const bank = fs.readdirSync(dir).filter((f) => f.endsWith('.json')).sort()
      .flatMap((f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')) as Problem[]);
    for (let seed = 1; seed <= 10; seed++) {
      const ex = buildExam(bank, mulberry(seed), {});
      expect(ex.notice).toBeUndefined();
      expect(ex.problems.some((p) => p.needs_review)).toBe(false);
    }
  });
});

describe('buildExam families (I2)', () => {
  it('never selects two items of the same family', () => {
    const pool: Problem[] = [];
    for (let i = 0; i < 12; i++) {
      pool.push(mk(`f${i}-mech`, 'mechanism', 12, { family: `F${i}` }));
      pool.push(mk(`f${i}-pick`, 'pick_product', 6, { family: `F${i}` }));
      pool.push(mk(`f${i}-explain`, 'explain', 6, { family: `F${i}` }));
    }
    for (let i = 0; i < 10; i++) pool.push(mk(`x${i}`, 'pick_faster', 20));
    for (let seed = 1; seed <= 30; seed++) {
      const ex = buildExam(pool, mulberry(seed), {});
      const fams = ex.problems.map((p) => p.family).filter(Boolean);
      expect(new Set(fams).size).toBe(fams.length);
      expect(ex.notice).toBeUndefined();
    }
  });
  it('real bank: no family appears twice in an exam', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const dir = path.resolve(__dirname, '../../content');
    const bank = fs.readdirSync(dir).filter((f) => f.endsWith('.json')).sort()
      .flatMap((f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')) as Problem[]);
    expect(bank.some((p) => p.group?.startsWith('ALL_REACTIONS_ANSWERS'))).toBe(false);
    for (let seed = 1; seed <= 20; seed++) {
      const fams = buildExam(bank, mulberry(seed), {}).problems.map((p) => p.family).filter(Boolean);
      expect(new Set(fams).size).toBe(fams.length);
    }
  });
});

describe('part order within a group (I3)', () => {
  it('orders parts by page then question part parsed from source, not by bank order', () => {
    const pool: Problem[] = [
      mk('q3b', 'mechanism', 15, { group: 'Q3', source: 'Quiz_3_Key p3 Q3b' }),
      mk('q3a', 'pick_product', 5, { group: 'Q3', source: 'Quiz_3_Key p3 Q3a' }),
      mk('q5c', 'mechanism', 10, { group: 'Q5', source: 'Quizzaam_3_Practice p8 Q5c' }),
      mk('q5a', 'mechanism', 10, { group: 'Q5', source: 'Quizzaam_3_Practice p6 Q5a' }),
      mk('q5b', 'spectro', 10, { group: 'Q5', source: 'Quizzaam_3_Practice p7-8 Q5b' }),
      mk('q1why', 'explain', 3, { group: 'Q1', source: 'Quiz_2_KEY p4 Q1a (why)' }),
      mk('q1c', 'classify', 3, { group: 'Q1', source: 'Quiz_2_KEY p4 Q1c' }),
      mk('q1a', 'classify', 3, { group: 'Q1', source: 'Quiz_2_KEY p4 Q1a' }),
      mk('q1b', 'classify', 3, { group: 'Q1', source: 'Quiz_2_KEY p4 Q1b' }),
      mk('q6x', 'mechanism', 3, { group: 'Q6', source: 'Quizzaam_3_Practice p9 Q6 step 2' }),
      mk('q6w', 'mechanism', 3, { group: 'Q6', source: 'Quizzaam_3_Practice p9 Q6 step 1' }),
      mk('w1', 'click_atom', 3, { group: 'W', source: 'Quiz_2_KEY p3 Q1 (b, 2nd page: most acidic H)' }),
      mk('w2', 'explain', 3, { group: 'W', source: 'Quiz_2_KEY p3 Q1 (b, 2nd page: explain)' }),
      mk('q9z', 'explain', 3, { group: 'Q9', source: 'whatever', part: 2 }),
      mk('q9y', 'explain', 3, { group: 'Q9', source: 'whatever', part: 1 }),
    ];
    const ex = buildExam(pool, mulberry(1), {});
    const ids = ex.problems.map((p) => p.id);
    const sub = (g: string[]) => ids.filter((x) => g.includes(x));
    expect(sub(['q3a', 'q3b'])).toEqual(['q3a', 'q3b']);
    expect(sub(['q5a', 'q5b', 'q5c'])).toEqual(['q5a', 'q5b', 'q5c']);
    expect(sub(['q1a', 'q1why', 'q1b', 'q1c'])).toEqual(['q1a', 'q1why', 'q1b', 'q1c']);
    expect(sub(['q6w', 'q6x'])).toEqual(['q6w', 'q6x']);
    expect(sub(['q9y', 'q9z'])).toEqual(['q9y', 'q9z']);
    expect(sub(['w1', 'w2'])).toEqual(['w1', 'w2']); // free-text annotations keep bank order
  });
});

describe('comparePartOrder', () => {
  it('sorts by page / Q / letter / numbered sub-part and keeps bank order for free-text annotations', () => {
    const src = (id: string, source: string, extra: Partial<Problem> = {}) => mk(id, 'explain', 1, { source, ...extra });
    const list = [
      src('acidh', 'Quiz_2_KEY p3 Q1 (b, 2nd page: most acidic H)'),
      src('acidwhy', 'Quiz_2_KEY p3 Q1 (b, 2nd page: explain)'),
      src('q1bc', 'Quiz_2_KEY p2 Q1b-c'),
      src('q1a', 'Quiz_2_KEY p2 Q1a'),
      src('s2', 'Quizzaam_3_Practice p9 Q6 step 2'),
      src('s10', 'Quizzaam_3_Practice p9 Q6 step 10'),
      src('s1', 'Quizzaam_3_Practice p9 Q6 step 1'),
      src('why', 'Quiz_2_KEY p4 Q1a (why)'),
      src('plain', 'Quiz_2_KEY p4 Q1a'),
    ];
    expect([...list].sort(comparePartOrder).map((p) => p.id))
      .toEqual(['q1a', 'q1bc', 'acidh', 'acidwhy', 'plain', 'why', 's1', 's2', 's10']);
  });
});
