import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { getRDKit } from './rdkit';
import { foldText, parsePracticeFocus, practiceHref, searchReactions, validateReactions, type ReactionEntry } from './reactions';
import { isProblemFile } from './content-files';
import type { Problem } from './types';

const entry = (over: Partial<ReactionEntry> = {}): ReactionEntry => ({
  id: 'alkene-hbr', group: 'Alkenes', name: 'HBr addition (Markovnikov)', reagents: 'HBr, Et₂O',
  example: 'CC1=CCCCC1>>CC1(Br)CCCCC1', source: 'ALL_REACTIONS_ANSWERS p1', problems: ['p1'], ...over,
});
const known = new Set(['p1', 'p2']);

describe('validateReactions', () => {
  it('accepts a well-formed entry', async () => {
    const rd = await getRDKit();
    expect(validateReactions(rd, [entry()], known)).toEqual([]);
  });
  it('rejects a non-array top level', async () => {
    const rd = await getRDKit();
    expect(validateReactions(rd, { a: 1 }, known)).toHaveLength(1);
  });
  it('reports duplicate ids', async () => {
    const rd = await getRDKit();
    expect(validateReactions(rd, [entry(), entry()], known).some((e) => /duplicate id/.test(e))).toBe(true);
  });
  it('reports missing required fields', async () => {
    const rd = await getRDKit();
    const bad = { ...entry() } as Partial<ReactionEntry>;
    delete bad.reagents;
    expect(validateReactions(rd, [bad], known).some((e) => /missing reagents/.test(e))).toBe(true);
  });
  it('reports an example that is not "A>>B"', async () => {
    const rd = await getRDKit();
    expect(validateReactions(rd, [entry({ example: 'CC1=CCCCC1' })], known).some((e) => /substrate>>product/.test(e))).toBe(true);
  });
  it('reports an unparsable molecule with its side', async () => {
    const rd = await getRDKit();
    const errs = validateReactions(rd, [entry({ example: 'CC1=CCCCC1>>CC1(Br)CCCC' })], known);
    expect(errs.some((e) => /product "CC1\(Br\)CCCC" does not parse/.test(e))).toBe(true);
  });
  it('checks every fragment of a multi-product example', async () => {
    const rd = await getRDKit();
    expect(validateReactions(rd, [entry({ example: 'C/C=C\\CC>>CC=O.C(C' })], known).some((e) => /product "C\(C"/.test(e))).toBe(true);
  });
  it('reports unknown and repeated problem ids, and an empty list', async () => {
    const rd = await getRDKit();
    expect(validateReactions(rd, [entry({ problems: ['nope'] })], known).some((e) => /unknown problem id "nope"/.test(e))).toBe(true);
    expect(validateReactions(rd, [entry({ problems: ['p1', 'p1'] })], known).some((e) => /listed twice/.test(e))).toBe(true);
    expect(validateReactions(rd, [entry({ problems: [] })], known).some((e) => /at least one/.test(e))).toBe(true);
  });
  it('reports a source that does not cite a sheet page', async () => {
    const rd = await getRDKit();
    expect(validateReactions(rd, [entry({ source: 'generated' })], known).some((e) => /source/.test(e))).toBe(true);
  });
  it('passes on the shipped content/reactions.json', async () => {
    const rd = await getRDKit();
    const ids = new Set(readdirSync('content').filter(isProblemFile)
      .flatMap((f) => JSON.parse(readFileSync(`content/${f}`, 'utf8')) as Problem[]).map((p) => p.id));
    const rx = JSON.parse(readFileSync('content/reactions.json', 'utf8'));
    expect(validateReactions(rd, rx, ids)).toEqual([]);
  });
});

describe('isProblemFile', () => {
  it('keeps problem files and skips the reaction reference', () => {
    expect(isProblemFile('final-alkenes.json')).toBe(true);
    expect(isProblemFile('reactions.json')).toBe(false);
    expect(isProblemFile('notes.md')).toBe(false);
  });
});

describe('searchReactions', () => {
  const list = [
    entry(),
    entry({ id: 'lindlar', group: 'Alkynes', name: 'Partial reduction to cis-alkene', reagents: 'H₂, Pd/C, BaSO₄', aliases: ['Lindlar'] }),
    entry({ id: 'mcpba', name: 'Epoxidation', reagents: 'mCPBA, CH₂Cl₂', notes: 'concerted' }),
  ];
  it('returns everything for an empty query', () => expect(searchReactions(list, '  ')).toHaveLength(3));
  it('matches aliases case-insensitively', () => expect(searchReactions(list, 'lindlar').map((e) => e.id)).toEqual(['lindlar']));
  it('matches reagents with ASCII digits against subscripts', () => expect(searchReactions(list, 'BaSO4').map((e) => e.id)).toEqual(['lindlar']));
  it('matches group and notes', () => {
    expect(searchReactions(list, 'alkynes').map((e) => e.id)).toEqual(['lindlar']);
    expect(searchReactions(list, 'concerted').map((e) => e.id)).toEqual(['mcpba']);
  });
  it('requires every term', () => expect(searchReactions(list, 'mcpba lindlar')).toEqual([]));
  it('folds subscripts', () => expect(foldText('H₂O₂')).toBe('h2o2'));
  it('ranks name/reagent/alias hits above notes-only hits', () => {
    const l = [entry({ id: 'halohydrin', reagents: 'Br₂, H₂O', notes: 'Same epoxide as mCPBA' }), list[2]];
    expect(searchReactions(l, 'mcpba').map((e) => e.id)).toEqual(['mcpba', 'halohydrin']);
  });
});

describe('practice deep link', () => {
  it('round-trips ids and label', () => {
    const href = practiceHref({ name: 'Deprotonation + alkylation', problems: ['a-1', 'b-2'] });
    expect(parsePracticeFocus(href)).toEqual({ ids: ['a-1', 'b-2'], label: 'Deprotonation + alkylation' });
  });
  it('is null without ids', () => {
    expect(parsePracticeFocus('#/practice')).toBeNull();
    expect(parsePracticeFocus('#/practice?ids=')).toBeNull();
  });
});
