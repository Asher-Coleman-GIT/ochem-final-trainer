import { beforeEach, describe, expect, it } from 'vitest';
import { defaultState, loadState, saveState, sanitizeState, STORAGE_KEY, type AppState } from './store';
import { exportEnvelope, exportFilename, mergeStates, parseProgressFile, problemCount } from './progress-io';

const S = (over: Partial<AppState> = {}): AppState => ({ ...defaultState(), ...over });
const A = (id: string, score: number, at: number) => ({ id, score, at });

describe('export / import round trip', () => {
  it('export → parse returns an equal state', () => {
    const s = S({ attempts: [A('a', 1, 10), A('b', 0.5, 20)], review: { a: { box: 2, due: 99 }, b: { box: 0, due: 5 } }, flags: { a: 'approved' } });
    const text = JSON.stringify(exportEnvelope(s, new Date('2026-12-15T10:00:00Z')), null, 2);
    const r = parseProgressFile(text);
    expect(r.ok && r.state).toEqual(s);
    expect(r.ok && r.exportedAt).toBe('2026-12-15T10:00:00.000Z');
  });
  it('wrapper fields', () => {
    const e = exportEnvelope(defaultState(), new Date('2026-01-02T03:04:05Z'));
    expect(e).toMatchObject({ app: 'ochem-final-trainer', version: 1, exportedAt: '2026-01-02T03:04:05.000Z' });
  });
  it('filename is dated', () => {
    expect(exportFilename(new Date(2026, 11, 5))).toBe('ochem-progress-2026-12-05.json');
  });
});

describe('parseProgressFile rejects', () => {
  const bad = (text: string) => { const r = parseProgressFile(text); expect(r.ok).toBe(false); return r.ok ? '' : r.error; };
  it('malformed JSON', () => expect(bad('{nope')).toMatch(/not valid JSON/));
  it('non-object JSON', () => { bad('[]'); bad('42'); bad('null'); });
  it('wrong app', () => expect(bad(JSON.stringify({ app: 'other', version: 1, state: defaultState() }))).toMatch(/not exported by/));
  it('missing/invalid version', () => { bad(JSON.stringify({ app: 'ochem-final-trainer', state: defaultState() })); bad(JSON.stringify({ app: 'ochem-final-trainer', version: 'x', state: defaultState() })); });
  it('newer version', () => expect(bad(JSON.stringify({ app: 'ochem-final-trainer', version: 2, state: defaultState() }))).toMatch(/newer/));
  it('state that fails sanitizeState', () => {
    expect(bad(JSON.stringify({ app: 'ochem-final-trainer', version: 1, state: { version: 1, attempts: 'x' } }))).toMatch(/damaged/);
    bad(JSON.stringify({ app: 'ochem-final-trainer', version: 1 }));
    expect(sanitizeState({ version: 1, attempts: 'x' })).toBeNull();
  });
  it('drops malformed entries inside a valid state, as sanitizeState does', () => {
    const r = parseProgressFile(JSON.stringify({ app: 'ochem-final-trainer', version: 1, state: { version: 1, attempts: [A('a', 1, 1), { id: 'b' }], review: { x: null }, flags: {} } }));
    expect(r.ok && r.state.attempts).toEqual([A('a', 1, 1)]);
    expect(r.ok && r.state.review).toEqual({});
  });
});

describe('failed import never mutates stored state', () => {
  let data: Record<string, string>;
  beforeEach(() => {
    data = {};
    (globalThis as unknown as { localStorage: unknown }).localStorage = { getItem: (k: string) => data[k] ?? null, setItem: (k: string, v: string) => { data[k] = v; } };
  });
  it('leaves localStorage and the loaded state untouched', () => {
    const s = S({ attempts: [A('a', 1, 1)], review: { a: { box: 1, due: 2 } } });
    saveState(s);
    const before = data[STORAGE_KEY];
    expect(parseProgressFile('garbage').ok).toBe(false);
    expect(parseProgressFile(JSON.stringify({ app: 'x' })).ok).toBe(false);
    expect(data[STORAGE_KEY]).toBe(before);
    expect(loadState()).toEqual(s);
  });
});

describe('mergeStates', () => {
  it('unions attempts, de-duplicates identical ones, sorts by time', () => {
    const cur = S({ attempts: [A('a', 1, 30), A('b', 0, 10)] });
    const inc = S({ attempts: [A('b', 0, 10), A('a', 0.5, 20)] });
    expect(mergeStates(cur, inc).attempts).toEqual([A('b', 0, 10), A('a', 0.5, 20), A('a', 1, 30)]);
  });
  it('merging the same export twice is idempotent', () => {
    const s = S({ attempts: [A('a', 1, 1)], review: { a: { box: 1, due: 5 } } });
    expect(mergeStates(s, s)).toEqual(s);
    const once = mergeStates(s, S({ attempts: [A('b', 1, 2)], review: { b: { box: 1, due: 6 } } }));
    expect(mergeStates(once, once)).toEqual(once);
  });
  it('keeps review entries that exist on one side only', () => {
    const m = mergeStates(S({ review: { a: { box: 1, due: 5 } } }), S({ review: { b: { box: 3, due: 9 } } }));
    expect(m.review).toEqual({ a: { box: 1, due: 5 }, b: { box: 3, due: 9 } });
  });
  it('shared id: the side with the later attempt wins its schedule', () => {
    const cur = S({ attempts: [A('a', 1, 100)], review: { a: { box: 4, due: 1000 } } });
    const inc = S({ attempts: [A('a', 0, 200)], review: { a: { box: 0, due: 210 } } });
    expect(mergeStates(cur, inc).review.a).toEqual({ box: 0, due: 210 });
    expect(mergeStates(inc, cur).review.a).toEqual({ box: 0, due: 210 });
  });
  it('shared id with equal last attempt: higher box, then later due', () => {
    const a = S({ attempts: [A('a', 1, 5)], review: { a: { box: 1, due: 50 } } });
    const b = S({ attempts: [A('a', 1, 5)], review: { a: { box: 2, due: 40 } } });
    expect(mergeStates(a, b).review.a.box).toBe(2);
    expect(mergeStates(b, a).review.a.box).toBe(2);
  });
  it('flags: union, current wins conflicts', () => {
    const m = mergeStates(S({ flags: { a: 'approved' } }), S({ flags: { a: 'flagged', b: 'flagged' } }));
    expect(m.flags).toEqual({ a: 'approved', b: 'flagged' });
  });
  it('does not mutate its inputs; unknown ids are kept', () => {
    const cur = S({ attempts: [A('deleted-problem', 1, 1)], review: { 'deleted-problem': { box: 1, due: 2 } } });
    const inc = S({ attempts: [A('b', 1, 2)] });
    const c0 = JSON.stringify(cur), i0 = JSON.stringify(inc);
    const m = mergeStates(cur, inc);
    expect(JSON.stringify(cur)).toBe(c0);
    expect(JSON.stringify(inc)).toBe(i0);
    expect(m.attempts.map((a) => a.id)).toContain('deleted-problem');
  });
});

describe('problemCount', () => {
  it('counts distinct ids across attempts and review', () => {
    expect(problemCount(S({ attempts: [A('a', 1, 1), A('a', 0, 2), A('b', 1, 3)], review: { b: { box: 1, due: 1 }, c: { box: 1, due: 1 } } }))).toBe(3);
    expect(problemCount(defaultState())).toBe(0);
  });
});
