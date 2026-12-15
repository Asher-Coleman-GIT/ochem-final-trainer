/**
 * Clash relief for RDKit 2-D depictions (pure geometry, no RDKit).
 *
 * RDKit packs disconnected fragments (substrate, reagent, H–A, B:) about one bond length apart, in no
 * particular direction, and can place a substituent label on top of another (CBD: the isopropenyl CH3 on
 * the phenol OH). Two moves:
 *  1. fragments are laid out in a row in SMILES order (pure translation), a set gap apart (renderMol uses
 *     1.2 bond lengths between drawn labels, 1.8 with a '+'; FRAG_GAP when no label sizes are given);
 *  2. inside a fragment, the smaller side of an acyclic bond u–v is rotated about u (or reflected across
 *     the u–v axis) when that increases the closest non-bonded distance, until it is >= CLASH_GAP.
 * Callers must check that stereo perceived from the new coordinates is unchanged (renderMol does).
 */
export interface P { x: number; y: number }

export const FRAG_GAP = 1.5;
export const CLASH_GAP = 1.0;
/**
 * Widest fragment row, in bond lengths (labels included), before arrangeFragments wraps to a second row.
 * At 1280 px a molecule canvas is shown 775–860 px wide, so 20 (+1.6 margin) keeps bonds >= ~36 px.
 * Narrower displays use rowMaxForWidth.
 */
export const ROW_MAX_W = 20;

/** Canvas margin in bond lengths (RDKit's padding + labels); autoSize in molsvg uses the same 1.6. */
export const ROW_MARGIN = 1.6;
const ROW_MIN_W = 5;

/**
 * Row width limit (bond lengths) for a molecule shown `cssPx` CSS px wide, chosen so that a row that
 * fills the width is drawn with bonds >= `bondCss` CSS px (phone tap targets, CLAUDE.md §7):
 * round(cssPx / bondCss − ROW_MARGIN), between ROW_MIN_W and ROW_MAX_W. 360 px → 8, >= ~770 px → 20.
 * `cssPx` <= 0 (not measured yet) gives ROW_MAX_W.
 */
export function rowMaxForWidth(cssPx: number, bondCss = 36): number {
  if (!(cssPx > 0)) return ROW_MAX_W;
  return Math.min(ROW_MAX_W, Math.max(ROW_MIN_W, Math.round(cssPx / bondCss - ROW_MARGIN)));
}

function meanBond(pos: P[], bonds: [number, number][]): number {
  if (!bonds.length) return 1.5;
  return bonds.reduce((s, [a, b]) => s + Math.hypot(pos[a].x - pos[b].x, pos[a].y - pos[b].y), 0) / bonds.length;
}

function components(n: number, adj: number[][], skip?: [number, number]): number[] {
  const comp = new Array(n).fill(-1);
  let c = 0;
  for (let s = 0; s < n; s++) {
    if (comp[s] >= 0) continue;
    const stack = [s];
    comp[s] = c;
    while (stack.length) {
      const u = stack.pop()!;
      for (const v of adj[u]) {
        if (skip && ((u === skip[0] && v === skip[1]) || (u === skip[1] && v === skip[0]))) continue;
        if (comp[v] < 0) { comp[v] = c; stack.push(v); }
      }
    }
    c++;
  }
  return comp;
}

/** Smallest distance (in bond lengths) between two atoms that are not directly bonded, within each fragment and across fragments. */
/**
 * Layout quality in bond lengths: the closest contact inside a fragment, or between fragments scaled
 * by CLASH_GAP / fragGap (the gap actually used), whichever is worse. >= 1 is clash-free.
 */
export function clashScore(pos: P[], bonds: [number, number][], fragGap: number): number {
  const c = closestNonBonded(pos, bonds);
  return Math.min(c.intra, c.inter * (CLASH_GAP / fragGap));
}

export function closestNonBonded(pos: P[], bonds: [number, number][]): { intra: number; inter: number } {
  const L = meanBond(pos, bonds);
  const n = pos.length;
  const adj: number[][] = Array.from({ length: n }, () => []);
  for (const [a, b] of bonds) { adj[a].push(b); adj[b].push(a); }
  const comp = components(n, adj);
  const bonded = new Set(bonds.flatMap(([a, b]) => [`${a},${b}`, `${b},${a}`]));
  let intra = Infinity;
  let inter = Infinity;
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      if (bonded.has(`${i},${j}`)) continue;
      const d = Math.hypot(pos[i].x - pos[j].x, pos[i].y - pos[j].y) / L;
      if (comp[i] === comp[j]) intra = Math.min(intra, d); else inter = Math.min(inter, d);
    }
  }
  return { intra, inter };
}

/**
 * Lay disconnected fragments out in a row, left → right in SMILES order (a fragment's rank is its lowest
 * atom index, which follows the SMILES string), each moved by a pure translation, bounding boxes
 * vertically centred on one baseline and `gapBonds` bond lengths apart.
 *
 * Wrap rule: when the row is wider than `maxRowW` bond lengths (default ROW_MAX_W; see rowMaxForWidth), the fragments are split, still in order, into the fewest rows that each fit
 * (a fragment wider than the limit gets its own row), choosing the split with the narrowest widest row.
 * Rows read top → bottom, are centred horizontally and `gapBonds` bond lengths apart. `gapBonds` sets the
 * gap (wider leaves room for a '+'); `pad[i]` is atom i's label half-width in bond lengths ("CH3", "HO⁻"),
 * so boxes, and therefore gaps and row widths, are measured from the drawn labels. Coordinates are
 * RDKit's (y up), so "below" is smaller y.
 */
export function arrangeFragments(pos0: P[], bonds: [number, number][], maxRowW = ROW_MAX_W, gapBonds = FRAG_GAP, pad?: number[]): P[] {
  const pos = pos0.map((p) => ({ ...p }));
  const n = pos.length;
  const adj: number[][] = Array.from({ length: n }, () => []);
  for (const [a, b] of bonds) { adj[a].push(b); adj[b].push(a); }
  const comp = components(n, adj);
  const nc = Math.max(-1, ...comp) + 1;
  if (nc < 2) return pos;
  const L = meanBond(pos, bonds);
  // components() numbers components in order of their lowest atom index: that is SMILES order.
  const members = Array.from({ length: nc }, (_, c) => comp.map((x, i) => (x === c ? i : -1)).filter((i) => i >= 0));
  const boxes = members.map((m) => {
    const xs = m.flatMap((i) => [pos[i].x - (pad?.[i] ?? 0) * L, pos[i].x + (pad?.[i] ?? 0) * L]);
    const ys = m.map((i) => pos[i].y);
    return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
  });
  const gap = gapBonds * L;
  const w = boxes.map((b) => b.x1 - b.x0);
  const rowW = (i: number, j: number) => w.slice(i, j).reduce((s, x) => s + x, 0) + gap * (j - i - 1);
  const limit = Math.max(maxRowW * L, ...w);
  // best[i] = fewest rows, then narrowest widest row, for fragments i..nc-1
  const best: { rows: number; widest: number; next: number }[] = new Array(nc + 1);
  best[nc] = { rows: 0, widest: 0, next: nc };
  for (let i = nc - 1; i >= 0; i--) {
    let pick: { rows: number; widest: number; next: number } | null = null;
    for (let j = i + 1; j <= nc; j++) {
      const rw = rowW(i, j);
      if (rw > limit + 1e-9 && j > i + 1) break;
      const cand = { rows: best[j].rows + 1, widest: Math.max(rw, best[j].widest), next: j };
      if (!pick || cand.rows < pick.rows || (cand.rows === pick.rows && cand.widest < pick.widest - 1e-9)) pick = cand;
    }
    best[i] = pick!;
  }
  const rows: number[][] = [];
  for (let i = 0; i < nc; i = best[i].next) rows.push(Array.from({ length: best[i].next - i }, (_, k) => i + k));
  const widest = Math.max(...rows.map((r) => rowW(r[0], r[r.length - 1] + 1)));
  let top = 0;
  for (const r of rows) {
    const h = Math.max(...r.map((c) => boxes[c].y1 - boxes[c].y0));
    const mid = top - h / 2;
    let x = (widest - rowW(r[0], r[r.length - 1] + 1)) / 2;
    for (const c of r) {
      const b = boxes[c];
      const dx = x - b.x0;
      const dy = mid - (b.y0 + b.y1) / 2;
      for (const i of members[c]) { pos[i].x += dx; pos[i].y += dy; }
      x += w[c] + gap;
    }
    top -= h + gap;
  }
  return pos;
}

/** Half-height of a drawn atom label, in bond lengths (RDKit's label font is ~0.42 bond lengths tall). */
export const LABEL_HALF_H = 0.25;
/** Clearance (bond lengths) wanted between two labels of atoms that are neither bonded nor geminal. */
export const LABEL_GAP_MIN = 0.35;

/**
 * Smallest gap, in bond lengths, between two drawn atom labels in the same fragment (boxes `pad[i]` bond
 * lengths either side of the atom and LABEL_HALF_H above and below), skipping bonded and geminal (1,3)
 * pairs, whose labels sit close by construction (the O's of a phosphate). Infinity when there is no such pair.
 * Catches "OH HO" side by side on a 1,3-diol drawn with both O's pointing down.
 */
export function labelGap(pos: P[], bonds: [number, number][], pad: number[]): number {
  return Math.min(Infinity, ...labelGaps(pos, bonds, pad));
}

/** Every label–label gap labelGap considers. */
function labelGaps(pos: P[], bonds: [number, number][], pad: number[]): number[] {
  const L = meanBond(pos, bonds);
  const n = pos.length;
  const adj: number[][] = Array.from({ length: n }, () => []);
  for (const [a, b] of bonds) { adj[a].push(b); adj[b].push(a); }
  const comp = components(n, adj);
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    if (!(pad[i] > 0)) continue;
    for (let j = i + 1; j < n; j++) {
      if (!(pad[j] > 0) || comp[i] !== comp[j] || adj[i].includes(j) || adj[i].some((k) => adj[k].includes(j))) continue;
      out.push(Math.max(Math.abs(pos[i].x - pos[j].x) / L - pad[i] - pad[j], Math.abs(pos[i].y - pos[j].y) / L - 2 * LABEL_HALF_H));
    }
  }
  return out;
}

/**
 * Closest non-bonded contact in bond lengths. Contacts between different fragments count as
 * d × CLASH_GAP / fragGap (fragGap = the gap the fragments were laid out with), so a move that relieves one
 * clash by pushing a substituent into another fragment (a reagent, B:, H–A) is not an improvement.
 */
function contactScore(pos: P[], bonded: Set<string>, comp: number[], L: number, fragGap: number): number {
  return Math.min(Infinity, ...contacts(pos, bonded, comp, L, fragGap).map((c) => c.d));
}

/** Every non-bonded contact contactScore considers. */
function contacts(pos: P[], bonded: Set<string>, comp: number[], L: number, fragGap: number): { d: number; intra: boolean }[] {
  const out: { d: number; intra: boolean }[] = [];
  for (let i = 0; i < pos.length; i++) {
    for (let j = i + 1; j < pos.length; j++) {
      if (bonded.has(`${i},${j}`)) continue;
      let d = Math.hypot(pos[i].x - pos[j].x, pos[i].y - pos[j].y) / L;
      if (comp[i] !== comp[j]) d *= CLASH_GAP / fragGap;
      out.push({ d, intra: comp[i] === comp[j] });
    }
  }
  return out;
}

const angleAt = (o: P, a: P, b: P) => {
  const c = ((a.x - o.x) * (b.x - o.x) + (a.y - o.y) * (b.y - o.y)) / ((Math.hypot(a.x - o.x, a.y - o.y) * Math.hypot(b.x - o.x, b.y - o.y)) || 1);
  return Math.acos(Math.max(-1, Math.min(1, c)));
};
const DEG = Math.PI / 180;
/** Widest bend allowed at a two-bond atom: RDKit labels a carbon whose bonds are within ~18° of linear. */
const MAX_BEND = 155 * DEG;
const MIN_BEND = 45 * DEG;

/**
 * May the head of pivot–head be rotated by `t` about the pivot? Only the pivot's bond angles change.
 * A linear pivot (alkyne, allene, > 170°) stays linear; otherwise no angle at a two-bond pivot may open
 * past MAX_BEND (a chain CH2 drawn near-linear gets an explicit "C" label), and no angle may close below
 * MIN_BEND (unless RDKit's own layout already had it that tight).
 */
function bendOk(pos: P[], adj: number[][], pivot: number, head: number, t: number): boolean {
  const o = pos[pivot];
  const h = pos[head];
  const others = adj[pivot].filter((v) => v !== head);
  if (others.some((v) => angleAt(o, pos[v], h) > 170 * DEG)) return false;
  const c = Math.cos(t);
  const si = Math.sin(t);
  const dx = h.x - o.x;
  const dy = h.y - o.y;
  const nh = { x: o.x + c * dx - si * dy, y: o.y + si * dx + c * dy };
  return others.every((v) => {
    const after = angleAt(o, pos[v], nh);
    const before = angleAt(o, pos[v], h);
    return (others.length > 1 || after <= MAX_BEND) && after >= Math.min(MIN_BEND, before - 1e-9);
  });
}

/**
 * Rotate / reflect substituents about acyclic bonds to relieve close contacts inside a fragment. With
 * `pad` (label half-widths, as for arrangeFragments) two labels closer than LABEL_GAP_MIN (labelGap) also
 * count as a clash.
 */
export function relieveClashes(pos0: P[], bonds: [number, number][], fragGap = FRAG_GAP, pad?: number[]): P[] {
  let pos = pos0.map((p) => ({ ...p }));
  const n = pos.length;
  const L = meanBond(pos, bonds);
  const adj: number[][] = Array.from({ length: n }, () => []);
  for (const [a, b] of bonds) { adj[a].push(b); adj[b].push(a); }
  const comp = components(n, adj);
  const bonded = new Set(bonds.flatMap(([a, b]) => [`${a},${b}`, `${b},${a}`]));
  const all = Array.from({ length: n }, (_, i) => i);
  // For every acyclic bond, the smaller side (as seen from the other end).
  const sides: { pivot: number; head: number; atoms: number[] }[] = [];
  for (const [a, b] of bonds) {
    const cut = components(n, adj, [a, b]);
    if (cut[a] === cut[b]) continue; // ring bond
    const sa = all.filter((i) => cut[i] === cut[a]);
    const sb = all.filter((i) => cut[i] === cut[b]);
    if (sb.length <= sa.length) sides.push({ pivot: a, head: b, atoms: sb });
    else sides.push({ pivot: b, head: a, atoms: sa });
  }
  const ANGLES = [15, -15, 30, -30, 45, -45, 60, -60].map((d) => (d * Math.PI) / 180);
  // A layout's worst contact (min) and total shortfall below CLASH_GAP over all contacts (deficit). A move
  // must raise the worst contact or, with label sizes, keep it and cut the shortfall (two symmetric clashes,
  // fixed one at a time). Without `pad` this is the original point-contact relief.
  const total = (p: P[]) => {
    const all = contacts(p, bonded, comp, L, fragGap);
    const labels = pad ? labelGaps(p, bonds, pad).map((g) => g + CLASH_GAP - LABEL_GAP_MIN) : [];
    let min = Infinity;
    for (const v of all) min = Math.min(min, v.d);
    let deficit = 0;
    // fragments are re-laid out afterwards, so only contacts inside a fragment count towards the shortfall
    for (const v of all) if (v.intra) deficit += Math.max(0, CLASH_GAP - v.d);
    for (const v of labels) { min = Math.min(min, v); deficit += Math.max(0, CLASH_GAP - v); }
    return { min, deficit };
  };
  const better = (a: { min: number; deficit: number }, b: { min: number; deficit: number }) =>
    a.min > b.min + 0.02 || (!!pad && a.min >= b.min - 1e-9 && a.deficit < b.deficit - 0.02);
  let score = total(pos);
  for (let pass = 0; pass < 8 && score.min < CLASH_GAP; pass++) {
    let best: { pos: P[]; score: { min: number; deficit: number } } | null = null;
    for (const s of sides) {
      const o = pos[s.pivot];
      const cands: P[][] = ANGLES.filter((t) => bendOk(pos, adj, s.pivot, s.head, t)).map((t) => {
        const c = Math.cos(t);
        const si = Math.sin(t);
        const np = pos.slice();
        for (const i of s.atoms) {
          const dx = pos[i].x - o.x;
          const dy = pos[i].y - o.y;
          np[i] = { x: o.x + c * dx - si * dy, y: o.y + si * dx + c * dy };
        }
        return np;
      });
      // reflection across the pivot–head axis
      const h = pos[s.head];
      const ax = h.x - o.x;
      const ay = h.y - o.y;
      const al = Math.hypot(ax, ay) || 1;
      const ux = ax / al;
      const uy = ay / al;
      const refl = pos.slice();
      for (const i of s.atoms) {
        const dx = pos[i].x - o.x;
        const dy = pos[i].y - o.y;
        const dot = dx * ux + dy * uy;
        refl[i] = { x: o.x + 2 * dot * ux - dx, y: o.y + 2 * dot * uy - dy };
      }
      cands.push(refl);
      for (const np of cands) {
        const sc = total(np);
        if (better(sc, score) && (!best || better(sc, best.score))) best = { pos: np, score: sc };
      }
    }
    if (!best) break;
    pos = best.pos;
    score = best.score;
  }
  return pos;
}
