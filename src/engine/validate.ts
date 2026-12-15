import type { RDKitModule } from './rdkit';
import type { Arrow, Option, Problem, Step } from './types';
import { diffGraphs, parseMapped, totalCharge, type MolGraph } from './molgraph';
import { applyArrows } from './arrows';
import { ringFlip } from './grade';

const msg = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** Parse with default RDKit settings; returns an error string or null. */
function checkParses(rd: RDKitModule, smiles: unknown, what: string): string | null {
  if (typeof smiles !== 'string' || !smiles) return `${what}: missing SMILES`;
  let m;
  try {
    m = rd.get_mol(smiles);
  } catch (e) {
    return `${what}: SMILES "${smiles}" does not parse (${msg(e)})`;
  }
  if (!m) return `${what}: SMILES "${smiles}" does not parse`;
  m.delete();
  return null;
}

const stripMaps = (s: string) => s.replace(/:(\d+)\]/g, ']');

/** Canonical SMILES (stereo retained) of each non-dummy fragment, after stripping atom maps. */
function canonFragments(rd: RDKitModule, smiles: string): string[] {
  const out: string[] = [];
  for (const frag of stripMaps(smiles).split('.')) {
    if (!frag || frag.includes('*')) continue;
    const m = rd.get_mol(frag);
    if (!m) throw new Error(`fragment "${frag}" does not parse`);
    out.push(m.get_smiles());
    m.delete();
  }
  return out;
}

/** Canonical SMILES (stereo kept) of a structure or reaction SMILES; the input itself if it does not parse. */
function canonical(rd: RDKitModule, smiles: string): string {
  const one = (s: string) => {
    const m = rd.get_mol(s);
    if (!m) return s;
    try { return m.get_smiles(); } finally { m.delete(); }
  };
  return smiles.includes('>>') ? smiles.split('>>').map(one).join('>>') : one(smiles);
}

function checkOptions(rd: RDKitModule, opts: Option[], label: string, errs: string[]) {
  const ids = new Set<string>();
  const seen = new Map<string, string>();
  for (const o of opts) {
    if (ids.has(o.id)) errs.push(`${label}: duplicate option id "${o.id}"`);
    ids.add(o.id);
    if (o.smiles === undefined && o.text === undefined) errs.push(`${label} option "${o.id}": needs smiles or text`);
    let parsed = false;
    if (o.smiles !== undefined) {
      const e = checkParses(rd, o.smiles, `${label} option "${o.id}"`);
      if (e) errs.push(e);
      else parsed = true;
    }
    // Two options showing the same structure and the same text are indistinguishable to the student.
    const key = `${o.smiles !== undefined && parsed ? canonical(rd, o.smiles) : o.smiles ?? ''}|${(o.text ?? '').trim().replace(/\s+/g, ' ').toLowerCase()}`;
    const prev = seen.get(key);
    if (prev !== undefined) errs.push(`${label}: duplicate option "${o.id}" (same structure/text as "${prev}")`);
    else seen.set(key, o.id);
  }
  return ids;
}

/**
 * Check one chain of steps (the main path, or a branch spliced onto its branching step): parsing, charge
 * balance, arrow replay (key + alternates), terminal step and product. Errors are pushed with `tag` in
 * front; step numbers are global (`offset` = index of chain[0] in the main path).
 */
function checkChain(rd: RDKitModule, chain: Step[], product: string, errs: string[], tag = '', offset = 0) {
  const push = (e: string) => errs.push(tag + e);
  const graphs: (MolGraph | null)[] = chain.map((s, i) => {
    try {
      return parseMapped(rd, s.smiles);
    } catch (e) {
      push(`step ${i + offset}: ${msg(e)}`);
      return null;
    }
  });
  const last = chain.length - 1;
  if ((chain[last].arrows ?? []).length > 0) push(`last step (${last + offset}) must be a terminal state with arrows: []`);

  for (let i = 0; i < last; i++) {
    const n = i + offset;
    const g = graphs[i];
    const next = graphs[i + 1];
    if (!g || !next) continue;
    if (totalCharge(g) !== totalCharge(next)) {
      push(`step ${n + 1}: total charge ${totalCharge(next)} != step ${n} charge ${totalCharge(g)}`);
    }
    const sets: [string, Arrow[]][] = [['arrows', chain[i].arrows]];
    (chain[i].alternates ?? []).forEach((alt, k) => sets.push([`alternate ${k}`, alt]));
    for (const [name, arrows] of sets) {
      const where = `step ${n}→${n + 1}${name === 'arrows' ? '' : ` (${name})`}`;
      try {
        const d = diffGraphs(applyArrows(g, arrows), next);
        for (const line of d) push(`${where}: ${line}`);
      } catch (e) {
        push(`${where}: ${msg(e)}`);
      }
    }
  }

  if (checkParses(rd, product, 'product')) return; // reported once, by the caller
  try {
    const want = canonFragments(rd, product);
    const have = canonFragments(rd, chain[last].smiles);
    if (want.length !== 1) push(`product "${product}" must be a single species`);
    else if (!have.includes(want[0])) {
      push(`product ${want[0]} not found among final-step species [${have.join(', ')}]`);
    }
  } catch (e) {
    push(`product comparison: ${msg(e)}`);
  }
}

function checkMechanism(rd: RDKitModule, p: Extract<Problem, { type: 'mechanism' }>, errs: string[]) {
  const steps: Step[] = p.steps ?? [];
  if (steps.length < 2) {
    errs.push('mechanism needs at least 2 steps (reactants + terminal state)');
    return;
  }
  const pe = checkParses(rd, p.product, 'product');
  if (pe) errs.push(pe);
  checkChain(rd, steps, p.product, errs);

  steps.forEach((s, n) => {
    (s.branches ?? []).forEach((b, k) => {
      const tag = `step ${n} branch ${k}: `;
      const want = steps.length - (n + 1);
      const bs: Step[] = Array.isArray(b?.steps) ? b.steps : [];
      if (want < 1) { errs.push(`${tag}the terminal step cannot branch`); return; }
      if (bs.length !== want) {
        errs.push(`${tag}has ${bs.length} steps, expected ${want} (same number of remaining steps as the main path)`);
        return;
      }
      bs.forEach((x, j) => {
        if (x.branches?.length) errs.push(`${tag}nested branches are not supported (branch step ${n + 1 + j})`);
      });
      // The branching step with the branch's arrows, followed by the branch's own steps.
      checkChain(rd, [{ smiles: s.smiles, arrows: b.arrows ?? [] }, ...bs], p.product, errs, tag, n);
    });
  });
}

/** Validate one problem. Returns errors (empty when valid). */
export function validateProblem(rd: RDKitModule, p: Problem): string[] {
  const errs: string[] = [];
  const any = p as unknown as Record<string, unknown>;
  for (const f of ['id', 'exam', 'topic', 'points', 'source', 'explanation', 'difficulty', 'prompt', 'type']) {
    if (any[f] === undefined || any[f] === null || any[f] === '') errs.push(`missing field "${f}"`);
  }
  if (![1, 2, 3].includes(p.difficulty as number)) errs.push(`difficulty must be 1, 2 or 3 (got ${String(p.difficulty)})`);
  if (![1, 2, 3, 'final'].includes(p.exam as number | string)) errs.push(`exam must be 1, 2, 3 or "final" (got ${String(p.exam)})`);
  if (!Array.isArray(p.topic) || p.topic.length === 0) errs.push('topic must be a non-empty array');
  if (typeof p.points !== 'number' || !(p.points > 0)) errs.push('points must be a positive number');

  const chk = (s: unknown, what: string) => {
    const e = checkParses(rd, s, what);
    if (e) errs.push(e);
  };

  switch (p.type) {
    case 'mechanism':
      checkMechanism(rd, p, errs);
      break;
    case 'pick_faster': {
      if (p.options?.length !== 2) errs.push('pick_faster needs exactly 2 options');
      const ids = checkOptions(rd, p.options ?? [], 'options', errs);
      if (!ids.has(p.correct)) errs.push(`correct "${p.correct}" is not an existing option id`);
      break;
    }
    case 'pick_product': {
      chk(p.reactant, 'reactant');
      if (!p.options || p.options.length < 4 || p.options.length > 5) errs.push('pick_product needs 4-5 options');
      const ids = checkOptions(rd, p.options ?? [], 'options', errs);
      if (!ids.has(p.correct)) errs.push(`correct "${p.correct}" is not an existing option id`);
      break;
    }
    case 'pick_reagents': {
      chk(p.start, 'start');
      chk(p.target, 'target');
      const ids = checkOptions(rd, p.options ?? [], 'options', errs);
      if (!ids.has(p.correct)) errs.push(`correct "${p.correct}" is not an existing option id`);
      break;
    }
    case 'click_atom': {
      if (p.mode !== 'any' && p.mode !== 'all') errs.push(`mode must be "any" or "all" (got ${String(p.mode)})`);
      try {
        const g = parseMapped(rd, p.smiles);
        for (const n of p.correct ?? []) if (!g.atoms.has(n)) errs.push(`correct map number ${n} does not exist in smiles`);
        if (!p.correct?.length) errs.push('correct must list at least one map number');
      } catch (e) {
        errs.push(`smiles: ${msg(e)}`);
      }
      break;
    }
    case 'rank': {
      const ids = checkOptions(rd, p.items ?? [], 'items', errs);
      const order = p.correctOrder ?? [];
      const sorted = [...order].sort().join('|');
      if (order.length !== ids.size || sorted !== [...ids].sort().join('|')) {
        errs.push('correctOrder must be a permutation of item ids');
      }
      break;
    }
    case 'classify': {
      (p.smiles ?? []).forEach((s, i) => chk(s, `smiles[${i}]`));
      const itemIds = new Set<string>();
      for (const it of p.items ?? []) {
        if (itemIds.has(it.id)) errs.push(`duplicate item id "${it.id}"`);
        itemIds.add(it.id);
        if (!it.choices?.includes(it.correct)) errs.push(`item "${it.id}": correct "${it.correct}" not in choices`);
      }
      break;
    }
    case 'equilibrium': {
      const sides = String(p.reaction ?? '').split('>>');
      if (sides.length !== 2) errs.push('reaction must be reaction SMILES "A>>B"');
      else sides.forEach((s, i) => chk(s, `reaction side ${i}`));
      // Convention: log K = pKa(right acid) − pKa(left acid); + favors right. Allow the grader's ±0.5 for key rounding.
      if (typeof p.pKaLeft === 'number' && typeof p.pKaRight === 'number') {
        const d = p.pKaRight - p.pKaLeft;
        const side = d > 0 ? 'right' : d < 0 ? 'left' : null;
        if (side && p.correctSide !== side) errs.push(`correctSide "${p.correctSide}" contradicts pKaRight − pKaLeft = ${+d.toFixed(2)} (expected "${side}")`);
        if (typeof p.correctLogK !== 'number' || Math.abs(p.correctLogK - d) > 0.5) {
          errs.push(`correctLogK ${String(p.correctLogK)} is not pKaRight − pKaLeft = ${+d.toFixed(2)} (±0.5)`);
        }
      } else errs.push('pKaLeft and pKaRight must be numbers');
      break;
    }
    case 'chair': {
      chk(p.smiles, 'smiles');
      const subs = new Set(p.substituents ?? []);
      for (const [name, m] of [['chairA', p.chairA], ['chairB', p.chairB]] as const) {
        for (const [pos, v] of Object.entries(m ?? {})) {
          if (!/^[1-6](ax|eq)$/.test(pos)) errs.push(`${name}: bad position "${pos}"`);
          if (!subs.has(v as string)) errs.push(`${name}.${pos}: "${v}" not in substituents`);
        }
      }
      const flip = ringFlip(p.chairA ?? {});
      const norm = (m: object) => JSON.stringify(Object.entries(m).sort(([x], [y]) => (x < y ? -1 : 1)));
      if (norm(flip) !== norm(p.chairB ?? {})) errs.push('chairB must equal ringFlip(chairA) (same carbon, ax <-> eq)');
      if (!['A', 'B', 'equal'].includes(p.moreStable)) errs.push('moreStable must be A, B or equal');
      break;
    }
    case 'newman': {
      const ids = new Set((p.options ?? []).map((o) => o.id));
      if (ids.size !== (p.options ?? []).length) errs.push('duplicate newman option id');
      for (const o of p.options ?? []) {
        if (o.dihedralOffset !== 0 && o.dihedralOffset !== 60) errs.push(`newman option "${o.id}": dihedralOffset must be 0 or 60 (got ${String(o.dihedralOffset)})`);
      }
      if (!ids.has(p.correct)) errs.push(`correct "${p.correct}" is not an existing option id`);
      break;
    }
    case 'spectro': {
      const ids = checkOptions(rd, p.candidates ?? [], 'candidates', errs);
      if (!ids.has(p.correct)) errs.push(`correct "${p.correct}" is not an existing candidate id`);
      if ((p.signalToLabel ?? []).length !== (p.h1 ?? []).length) errs.push('signalToLabel.length must equal h1.length');
      for (const l of p.signalToLabel ?? []) if (!p.hLabels?.includes(l)) errs.push(`signalToLabel entry "${l}" not in hLabels`);
      // Every candidate must be labeled with every hLabel, or labels on only the correct one leak the answer.
      const esc = (x: string) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      for (const c of p.candidates ?? []) {
        for (const l of p.hLabels ?? []) {
          if (!new RegExp(`(^|[^A-Za-z0-9])${esc(l)}(?![A-Za-z0-9])`).test(c.text ?? '')) errs.push(`candidate "${c.id}": text must contain hLabel "${l}"`);
        }
      }
      break;
    }
    case 'explain':
      if (!p.rubric || p.rubric.length < 3 || p.rubric.length > 5) errs.push('rubric must have 3-5 items');
      if (!p.keyAnswer) errs.push('missing keyAnswer');
      break;
    default:
      errs.push(`unknown type "${String((p as { type?: unknown }).type)}"`);
  }
  return errs;
}

/** Validate every problem plus bank-wide checks. Each error is prefixed with the problem id. */
export function validateBank(rd: RDKitModule, ps: Problem[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  ps.forEach((p, i) => {
    const id = p?.id ?? `#${i}`;
    if (seen.has(id)) out.push(`${id}: duplicate id`);
    seen.add(id);
    let errs: string[];
    try {
      errs = validateProblem(rd, p);
    } catch (e) {
      errs = [`validator crashed: ${msg(e)}`];
    }
    for (const e of errs) out.push(`${id}: ${e}`);
  });
  return out;
}
