import type { RDKitModule } from './rdkit';

/** One row of the instructor's reaction sheet (content/reactions.json). */
export interface ReactionEntry {
  id: string;
  /** The sheet's section ("Alkenes", "Alkynes", "Alcohols", "Epoxides", "Carbonyls"). */
  group: string;
  name: string;
  /** As written on the sheet. */
  reagents: string;
  /** Reaction SMILES "substrate>>product" using the sheet's own example. */
  example: string;
  regio?: string;
  stereo?: string;
  intermediate?: string;
  notes?: string;
  /** Extra search terms (reagent nicknames, named reactions). */
  aliases?: string[];
  /** "ALL_REACTIONS_ANSWERS p3" */
  source: string;
  /** Ids of problems that practise this reaction. */
  problems: string[];
  needs_review?: boolean;
}

const REQUIRED = ['id', 'group', 'name', 'reagents', 'example', 'source'] as const;
const OPTIONAL_TEXT = ['regio', 'stereo', 'intermediate', 'notes'] as const;

/**
 * Checks content/reactions.json: required fields, unique ids, `example` is "A>>B" with every molecule
 * parsing in RDKit, `problems` is a non-empty list of existing problem ids, source cites the sheet.
 */
export function validateReactions(rd: RDKitModule, entries: unknown, problemIds: ReadonlySet<string>): string[] {
  if (!Array.isArray(entries)) return ['reactions.json: top level must be an array'];
  const errs: string[] = [];
  const ids = new Set<string>();
  entries.forEach((raw, i) => {
    const e = raw as Partial<ReactionEntry>;
    const label = `reactions.json[${i}]${typeof e?.id === 'string' ? ` "${e.id}"` : ''}`;
    if (!e || typeof e !== 'object') { errs.push(`${label}: not an object`); return; }
    for (const k of REQUIRED) if (typeof e[k] !== 'string' || !(e[k] as string).trim()) errs.push(`${label}: missing ${k}`);
    for (const k of OPTIONAL_TEXT) if (e[k] !== undefined && (typeof e[k] !== 'string' || !e[k]!.trim())) errs.push(`${label}: ${k} must be non-empty text`);
    if (e.aliases !== undefined && (!Array.isArray(e.aliases) || e.aliases.some((a) => typeof a !== 'string' || !a.trim()))) errs.push(`${label}: aliases must be a list of non-empty strings`);
    if (typeof e.id === 'string') {
      if (ids.has(e.id)) errs.push(`${label}: duplicate id`);
      ids.add(e.id);
    }
    if (typeof e.source === 'string' && !/^ALL_REACTIONS_ANSWERS p\d+$/.test(e.source)) errs.push(`${label}: source must look like "ALL_REACTIONS_ANSWERS p3"`);
    if (typeof e.example === 'string' && e.example) {
      const sides = e.example.split('>>');
      if (sides.length !== 2 || !sides[0] || !sides[1]) errs.push(`${label}: example must be "substrate>>product"`);
      else {
        for (const [side, smi] of [['substrate', sides[0]], ['product', sides[1]]] as const) {
          for (const frag of smi.split('.')) {
            let m = null;
            try { m = rd.get_mol(frag); } catch { m = null; }
            if (!m || !m.is_valid()) errs.push(`${label}: ${side} "${frag}" does not parse`);
            m?.delete();
          }
        }
      }
    }
    if (!Array.isArray(e.problems) || e.problems.length === 0) errs.push(`${label}: problems must list at least one problem id`);
    else {
      const seen = new Set<string>();
      for (const id of e.problems) {
        if (typeof id !== 'string' || !problemIds.has(id)) errs.push(`${label}: unknown problem id "${String(id)}"`);
        if (seen.has(id)) errs.push(`${label}: problem id "${id}" listed twice`);
        seen.add(id);
      }
    }
  });
  return errs;
}

/** Lower-cased, subscript digits folded to ASCII, so "H2O2" finds "H₂O₂" and "pbr3" finds "PBr₃". */
export function foldText(s: string): string {
  return s.replace(/[₀-₉]/g, (c) => String(c.charCodeAt(0) - 0x2080)).toLowerCase();
}

/** Entries matching every whitespace-separated term of `query` (name, reagents, group, notes, regio/stereo/intermediate, aliases). */
export function searchReactions<T extends ReactionEntry>(entries: readonly T[], query: string): T[] {
  const terms = foldText(query).split(/\s+/).filter(Boolean);
  if (!terms.length) return [...entries];
  const text = (xs: (string | undefined)[]) => foldText(xs.filter(Boolean).join(' \u0001 '));
  const scored: { e: T; direct: boolean }[] = [];
  for (const e of entries) {
    const core = text([e.name, e.reagents, e.group, ...(e.aliases ?? [])]);
    const all = core + ' \u0001 ' + text([e.notes, e.regio, e.stereo, e.intermediate]);
    if (terms.every((t) => all.includes(t))) scored.push({ e, direct: terms.every((t) => core.includes(t)) });
  }
  // Direct hits (name / reagents / group / aliases) first, then matches only in the descriptive fields; sheet order within each.
  return [...scored.filter((x) => x.direct), ...scored.filter((x) => !x.direct)].map((x) => x.e);
}

/** Practice deep link for a reaction's problems. */
export function practiceHref(e: Pick<ReactionEntry, 'name' | 'problems'>): string {
  return `#/practice?ids=${e.problems.map(encodeURIComponent).join(',')}&label=${encodeURIComponent(e.name)}`;
}

/** Parses "#/practice?ids=a,b&label=..." → { ids, label } (null when no ids). */
export function parsePracticeFocus(hash: string): { ids: string[]; label: string } | null {
  const q = hash.split('?')[1];
  if (!q) return null;
  const params = new URLSearchParams(q);
  const ids = (params.get('ids') ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  if (!ids.length) return null;
  return { ids, label: params.get('label') ?? `${ids.length} selected problems` };
}
