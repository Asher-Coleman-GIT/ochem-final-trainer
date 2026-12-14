# OChem Final Trainer Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A local, single-user Vite/React practice app for the CHEM 2311 final with click-to-push arrow mechanisms, 12 question types, a validated problem bank transcribed from the course keys plus generated variants, and Practice/Exam/Review/Audit modes.

**Architecture:** Pure TypeScript engine (`src/engine/`) holds the problem schema, a molecular graph built from atom-mapped SMILES via RDKit.js, arrow application (bond-order and formal-charge bookkeeping), and per-type graders; it runs identically in the browser and in Node (the validator and Vitest). `src/render/` wraps RDKit `MolDraw2D` SVG and adds hit targets, lone-pair dots and curved arrows, plus hand-built chair and Newman SVGs. Content is JSON in `content/`, one file per topic, checked by `scripts/validate-content.ts`.

**Tech Stack:** Vite + React 18 + TypeScript (strict), `@rdkit/rdkit` (WASM, 2026.9.x), Vitest, `tsx` for scripts, Python `pymupdf` (already installed, `--user`) only for rasterizing PDFs.

**Spec:** `CLAUDE.md` (repo root). It is binding. Read §§3–4 for any engine/UI task and §§1–2, 6 for any content task.

## Global Constraints

- Correctness of chemistry content matters more than UI polish. A wrong answer key is worse than a missing problem.
- Almost all chemistry in the PDFs is drawn: rasterize every page and read the page images. Never trust extracted text for structures.
- Where the key is handwritten and ambiguous, set `needs_review: true` rather than guessing. If a topic's scope is ambiguous, do not invent: mark `needs_review: true` and note it in the task report (the controller collects these for Asher).
- `ALL_REACTIONS_ANSWERS.pdf` is the authority on which reactions are in scope.
- Every problem has: `id`, `exam` (1/2/3/"final"), `topic` (string[]), `points`, `source` (`"Quiz_3_Key p2 Q2"` or `"generated"`), `explanation`, `difficulty`.
- Spectra are tables of shift / multiplicity / integration; no simulated spectrum images.
- Mechanism grading: the user's arrow set must equal the key's set (order-insensitive), with `alternates: Arrow[][]`. Partial credit per step.
- Equilibrium: Keq magnitude = 10^ΔpKa; sign convention + = favors right, − = favors left; tolerance ±0.5 log units.
- Chair: an SVG chair template with 12 positions (ax/eq on 6 carbons); the app checks both chairs and the "more stable" pick.
- Must work on a phone browser: tap targets ≥ 36 px on atoms.
- No backend; all state in localStorage; `npm run dev` runs it; `npm run validate` runs the content validator; `npm test` runs Vitest.
- Layout: `src/engine/`, `src/render/`, `src/modes/`, `content/`, `scripts/validate-content.ts`, `source/` (read-only; never write into it).
- Rendered page images go in `build/pages/<pdf-stem>/p-<NN>.png` (git-ignored, 150 dpi).
- Exam mode: 100–150 pts, 5–8 multi-part questions, ~⅓ of points from mechanisms, optional timer, feedback only at the end. Flagged items are excluded from Exam mode.
- Content targets (§6.3): 60+ mechanisms, 40 product/faster/reagent MC, 30 acid-base/resonance/MO, 30 stereo/conformation, 10 spectroscopy. These counts include transcribed items.
- Commit after each task with a message ending `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Never push.

## Review Focus

1. **Proton transfers with implicit H.** A step where H moves but the SMILES keeps the H implicit would make the validator pass silently or fail with a cryptic error. Any atom whose H count changes between steps must have that H as an explicit mapped `[H:n]` atom, and the validator must report "implicit H count changed on atom map N" (test in Task 2).
2. **Crowded atoms on a phone.** Atoms closer than 36 px make overlapping hit targets, so a tap must resolve to the nearest atom center and never to two atoms (test in Task 5).
3. **Duplicate or extra arrows.** A user who draws the same arrow twice, or the key's arrows plus one extra, must not be graded correct (test in Task 3).
4. **Corrupt or old localStorage.** Unparseable or wrong-version stored state must reset to defaults, not crash the app (test in Task 13).
5. **Small exam pool.** If too few unflagged problems exist to hit 100 pts or ⅓ mechanism points, Exam mode builds the best set it can and shows a notice instead of looping or throwing (test in Task 13).

---

## Shared schema (defined in Task 1, referenced everywhere)

`src/engine/types.ts` exports these exact names:

```ts
export type Exam = 1 | 2 | 3 | 'final';
export interface ProblemBase {
  id: string; exam: Exam; topic: string[]; points: number;
  source: string;            // "Quiz_3_Key p2 Q2" | "generated"
  explanation: string; difficulty: 1 | 2 | 3;
  prompt: string;            // question text shown to the user (markdown-lite)
  group?: string;            // parts of one multi-part source question share a group id
  needs_review?: boolean;
}
// Arrow model: verbatim from CLAUDE.md §4
export type ElectronSource = { kind: 'lone_pair'; atom: number } | { kind: 'bond'; atoms: [number, number] };
export type ElectronSink = { kind: 'atom'; atom: number } | { kind: 'new_bond'; atoms: [number, number] } | { kind: 'bond'; atoms: [number, number] };
export interface Arrow { from: ElectronSource; to: ElectronSink }
export interface Step { smiles: string; arrows: Arrow[]; alternates?: Arrow[][]; label?: string; hint?: string }
export interface MechanismProblem extends ProblemBase { type: 'mechanism'; steps: Step[] /* last step: arrows [] terminal state */; product: string /* final species SMILES, stereo included */ }
export interface Option { id: string; smiles?: string; text?: string }  // at least one of smiles/text
export interface PickFasterProblem extends ProblemBase { type: 'pick_faster'; options: [Option, Option]; correct: string }
export interface PickProductProblem extends ProblemBase { type: 'pick_product'; reactant: string; reagents: string; options: Option[]; correct: string }
export interface PickReagentsProblem extends ProblemBase { type: 'pick_reagents'; start: string; target: string; options: Option[]; correct: string }
export interface ClickAtomProblem extends ProblemBase { type: 'click_atom'; smiles: string; correct: number[] /* atom map numbers; any one (mode 'any') or all (mode 'all') */; mode: 'any' | 'all' }
export interface RankProblem extends ProblemBase { type: 'rank'; items: Option[]; correctOrder: string[]; direction: string /* e.g. "most acidic first" */ }
export interface ClassifyProblem extends ProblemBase { type: 'classify'; smiles?: string[]; items: { id: string; label: string; choices: string[]; correct: string }[] }
export interface EquilibriumProblem extends ProblemBase { type: 'equilibrium'; reaction: string /* reaction SMILES */; pKaLeft: number; pKaRight: number; correctSide: 'left' | 'right'; correctLogK: number /* signed */ }
export type ChairPos = `${1|2|3|4|5|6}${'ax'|'eq'}`;
export interface ChairProblem extends ProblemBase { type: 'chair'; smiles: string; substituents: string[] /* labels e.g. "OH","CH3" */; chairA: Partial<Record<ChairPos, string>>; chairB: Partial<Record<ChairPos, string>>; moreStable: 'A' | 'B' | 'equal' }
export interface NewmanOption { id: string; front: [string, string, string]; back: [string, string, string]; dihedralOffset: 0 | 60 /* 0 eclipsed, 60 staggered */ }
export interface NewmanProblem extends ProblemBase { type: 'newman'; options: NewmanOption[]; correct: string }
export interface SpectroSignal { shift: string; mult: string; integ: string }
export interface SpectroProblem extends ProblemBase { type: 'spectro'; formula: string; ms?: string; c13?: string[]; h1: SpectroSignal[]; candidates: Option[]; correct: string; hLabels: string[] /* "Ha","Hb"... */; signalToLabel: string[] /* index-aligned with h1 */ }
export interface ExplainProblem extends ProblemBase { type: 'explain'; keyAnswer: string; rubric: string[] /* 3–5 items */ }
export type Problem = MechanismProblem | PickFasterProblem | PickProductProblem | PickReagentsProblem | ClickAtomProblem | RankProblem | ClassifyProblem | EquilibriumProblem | ChairProblem | NewmanProblem | SpectroProblem | ExplainProblem;
export interface GradeResult { score: number /* 0..1 */; correct: boolean; feedback: string[] }
```

**SMILES conventions (binding for all content):** every heavy atom in a `mechanism` step carries an atom-map number; any H that is transferred is written as an explicit mapped atom `[H:n]`. Generic pseudo-species use dummy atoms with map numbers ≥ 900: base `B:` = `[*-:9xx]`, acid `H–A` = `[H:9xx][*:9yy]`; `H₃O⁺` may be written explicitly as `[OH2+:n][H:m]`-style mapped water. The renderer labels map ≥ 900 dummies as `B` / `A`.

---

### Task 1: Scaffold, schema, PDF rasterization

**Files:**
- Create: `package.json`, `vite.config.ts`, `tsconfig.json`, `index.html`, `src/main.tsx`, `src/App.tsx` (placeholder), `src/engine/types.ts` (verbatim schema above), `src/engine/rdkit.ts`, `scripts/rasterize.py`, `src/engine/rdkit.test.ts`
- Modify: `.gitignore` (already ignores `build/`, `node_modules/`, `dist/`, `.superpowers/`)

**Interfaces:**
- Produces: `getRDKit(): Promise<RDKitModule>` in `src/engine/rdkit.ts`, which works in the browser (WASM served from `node_modules/@rdkit/rdkit/dist/RDKit_minimal.wasm` via Vite `?url` or a copy in `public/`) and in Node (Vitest/tsx); it is memoized. npm scripts `dev`, `build`, `test` (vitest run), `validate` (`tsx scripts/validate-content.ts`).

- [ ] **Step 1:** `npm create vite@latest . -- --template react-ts` (or by hand), then add `@rdkit/rdkit`, `vitest`, `tsx`, `@types/node`. Write `src/engine/types.ts` verbatim from the Shared schema.
- [ ] **Step 2: Failing test** `src/engine/rdkit.test.ts`: `getRDKit()` resolves; `rd.get_mol('[CH3:1][Br:2]')` is valid; `get_mol('C1CC')` is null or invalid.
- [ ] **Step 3:** Implement `getRDKit`. Run `npm test`: PASS. Run `npm run build`: succeeds.
- [ ] **Step 4:** `scripts/rasterize.py`: for each `source/*.pdf`, render every page at 150 dpi with `pymupdf` into `build/pages/<stem with spaces/parens replaced by _>/p-NN.png`. Run it and confirm the page counts are ALL_REACTIONS 11, Practice_Quiz_2 9, Quiz_1_KEY 9, Quiz_2_KEY 11, Quiz_3_Key 6, Quizzaam 3 Practice 9, and PracticeQuiz1Key ≥ 1 (print each count).
- [ ] **Step 5: Commit** `feat: scaffold app, problem schema, RDKit loader, PDF rasterizer`.

### Task 2: Molecular graph and arrow application

**Files:**
- Create: `src/engine/molgraph.ts`, `src/engine/arrows.ts`, `src/engine/molgraph.test.ts`, `src/engine/arrows.test.ts`

**Interfaces:**
- Consumes: `getRDKit`, `Arrow`, `Step`.
- Produces:
  - `interface GAtom { map: number; symbol: string; charge: number; implicitH: number }`, `interface MolGraph { atoms: Map<number, GAtom>; bonds: Map<string, number> /* key "a-b" with a<b, value bond order 1|2|3 (aromatic → kekulized) */ }`
  - `parseMapped(rd, smiles): MolGraph`: throws `Error("unmapped heavy atom ...")` if any heavy atom lacks a map number, and `Error("duplicate map N")` on duplicates. Uses RDKit JSON (`mol.get_json()`) after kekulization.
  - `applyArrows(g: MolGraph, arrows: Arrow[]): MolGraph`: pure; throws on an arrow from a bond that does not exist.
  - `diffGraphs(a: MolGraph, b: MolGraph): string[]`: empty when same; messages such as `"bond 3-5: expected order 1, got 2"`, `"atom 4 charge: expected +1, got 0"`, `"implicit H count changed on atom map 4"`.
  - `totalCharge(g): number`.

Bookkeeping rules (the algorithm; these are not derivable from the signature):
| arrow | bond changes | charge changes |
|---|---|---|
| lone_pair A → new_bond/bond A–B | A–B += 1 | A += 1, B −= 1 |
| bond A–B → atom B | A–B −= 1 (0 deletes the bond) | A += 1, B −= 1 |
| bond A–B → new_bond/bond B–C | A–B −= 1, B–C += 1 | A += 1, C −= 1 |
| bond A–B → atom A | mirror of the above | B += 1, A −= 1 |
For a bond→bond arrow, the shared atom is the pivot; if the two bonds share no atom, throw. Implicit H counts never change through arrows.

- [ ] **Step 1: Failing tests** (`arrows.test.ts`):
  - SN2: `[OH-:1].[CH3:2][Br:3]` with arrows `{lone_pair 1 → new_bond [1,2]}`, `{bond [2,3] → atom 3}` gives a graph whose `diffGraphs` against `parseMapped('[OH:1][CH3:2].[Br-:3]')` is `[]`.
  - Protonation of an alkene with explicit H: `[CH2:1]=[CH:2][CH3:3].[H:4][Br:5]` with `{bond[1,2] → new_bond[1,4]}`, `{bond[4,5] → atom 5}` gives `[CH2:1]([H:4])[CH+:2][CH3:3].[Br-:5]`. Note that C1 keeps implicitH 2, and the H is explicit.
  - Review Focus 1: the same protonation compared against `[CH3:1][CH+:2][CH3:3].[Br-:5]` (H made implicit) gives a diff containing `"implicit H count changed on atom map 1"`.
  - 1,2-hydride shift with explicit H: `[CH3:1][C:2]([H:9])([CH3:3])[CH+:4][CH3:5]` → arrow `{bond[2,9] → new_bond[9,4]}` → `[CH3:1][C+:2]([CH3:3])[CH:4]([H:9])[CH3:5]`.
  - `applyArrows` with an arrow from a non-existent bond throws.
  - `totalCharge` is equal before and after each case above.
- [ ] **Step 2:** Run `npx vitest run src/engine/arrows.test.ts`: FAIL.
- [ ] **Step 3:** Implement `molgraph.ts` and `arrows.ts`.
- [ ] **Step 4:** Run: PASS. Also `molgraph.test.ts`: an unmapped heavy atom throws; aromatic `c1ccccc1` (mapped) kekulizes to alternating 1/2.
- [ ] **Step 5: Commit** `feat(engine): atom-mapped molgraph and arrow bookkeeping`.

### Task 3: Mechanism grading and common-error feedback

**Files:**
- Create: `src/engine/grade-mechanism.ts`, `src/engine/grade-mechanism.test.ts`

**Interfaces:**
- Consumes: `Arrow`, `Step`, `MolGraph`, `parseMapped` (to know which atoms have lone pairs / are H).
- Produces:
  - `arrowKey(a: Arrow): string`: canonical string (bond atoms sorted) used for set comparison.
  - `gradeStep(user: Arrow[], step: Step, g: MolGraph): { correct: boolean; feedback: string[]; missing: number; extra: number }`
  - `scoreMechanism(stepResults: { correct: boolean; hintsUsed: number; revealed: boolean }[]): number`: 0..1; a correct step = 1, each hint −0.25 (floor 0.25), revealed = 0, averaged over steps.
  - `nextHint(user: Arrow[], step: Step): Arrow | null`: the first key arrow the user has not drawn.

Feedback strings (exact copy):
- Arrow from an atom without a lone pair (e.g. a cation or an H): `"Arrows start at electrons — a lone pair or a bond — not at an atom."`
- Reversed arrow (the user's arrow equals a key arrow with source/sink swapped, e.g. electrophile → nucleophile): `"This arrow points backwards: electrons flow from the nucleophile (electron-rich) to the electrophile."`
- Key has a bond-to-H arrow that the user lacks: `"Missing the proton-transfer arrow: show the bond to H breaking / forming."`
- Otherwise when wrong: `"Not quite — {missing} arrow(s) missing, {extra} extra."`

- [ ] **Step 1: Failing tests:** exact-set match is correct regardless of order; a match against any `alternates` entry is correct; Review Focus 3: key arrows + one duplicate is incorrect, and key + one extra is incorrect with extra=1; each of the three specific feedback strings fires on a crafted case; `scoreMechanism([{correct:true,hintsUsed:1,revealed:false},{correct:false,hintsUsed:0,revealed:true}])` is `0.375`.
- [ ] **Step 2:** Run: FAIL. **Step 3:** Implement. **Step 4:** Run: PASS.
- [ ] **Step 5: Commit** `feat(engine): mechanism grading with common-error feedback`.

### Task 4: Content loader and validator script

**Files:**
- Create: `src/engine/content.ts`, `scripts/validate-content.ts`, `src/engine/validate.ts`, `src/engine/validate.test.ts`, `content/demo.json` (one SN2 mechanism: CH3Br + OH⁻, `source: "generated"`)

**Interfaces:**
- Produces:
  - `loadAllProblems(): Problem[]` in `content.ts` (Vite `import.meta.glob('/content/*.json', { eager: true })` for the browser; the validator reads files with `fs`).
  - `validateProblem(rd, p: Problem): string[]`: errors, empty when valid.
  - `validateBank(rd, ps: Problem[]): string[]`, which adds duplicate `id` checks.
  - CLI `npm run validate` prints `✓ N problems valid` and exits 0, or prints every error prefixed with the problem id and exits 1.

Checks (CLAUDE.md §4 plus the schema):
1. Required base fields present; `difficulty` ∈ {1,2,3}; `rubric` length 3–5 for `explain`; `options` 4–5 for `pick_product`.
2. Every SMILES in the problem (steps, product, options, reactant, candidates, etc.) parses in RDKit.
3. Mechanism: each step's `totalCharge` equals the previous step's; `diffGraphs(applyArrows(step n), parse(step n+1))` is `[]` (fail loudly with the step index and diff); the **last step is a terminal state with `arrows: []`** whose `smiles` carries stereo (the arrows of the step before it are checked against it by connectivity, as above); after stripping map numbers, its fragments' canonical SMILES (stereo included, from RDKit) must contain the canonical `product`. Spectator pseudo-species (map ≥ 900) and counter-ions are allowed as extra fragments. A mechanism whose last step has arrows is an error.
4. MC types: `correct` names exactly one existing option id; option ids are unique. `rank`: `correctOrder` is a permutation of item ids. `classify`: each `correct` ∈ `choices`. `spectro`: `signalToLabel.length === h1.length` and every label ∈ `hLabels`. `click_atom`: every `correct` map number exists in `smiles`.

- [ ] **Step 1: Failing tests:** the demo SN2 (2 steps: reactants with arrows, then terminal products with `arrows: []`) is valid; a mutated copy whose step 2 has the wrong charge gives an error mentioning `step 1`; a product mismatch is reported; a `pick_product` with two options marked correct (impossible by schema, so test `correct` pointing to a missing id) is reported; a duplicate id is reported.
- [ ] **Step 2–4:** FAIL, then implement, then PASS. `npm run validate` prints `✓ 1 problems valid`.
- [ ] **Step 5: Commit** `feat: content loader and validator`.

### Task 5: Molecule rendering, hit targets, arrow drawing, SN2 demo

**Files:**
- Create: `src/render/molsvg.ts`, `src/render/MoleculeView.tsx`, `src/render/ArrowLayer.tsx`, `src/modes/MechanismPlayer.tsx`, `src/render/molsvg.test.ts`
- Modify: `src/App.tsx` (shows the demo mechanism from `content/demo.json`)

**Interfaces:**
- Consumes: `getRDKit`, `parseMapped`, `gradeStep`, `nextHint`, `applyArrows`, `scoreMechanism`.
- Produces:
  - `renderMol(rd, smiles, opts: { width: number; height: number; lonePairs: boolean }): { svg: string; atoms: { map: number; x: number; y: number; symbol: string; lonePairs: number }[]; bonds: { a: number; b: number; x: number; y: number }[] }`. Coordinates are in SVG pixel space. Map numbers are not drawn as labels (strip them for drawing, or use the draw option that hides them) but are kept for identity. Derive atom pixel coordinates from RDKit's drawing (e.g. `get_svg_with_highlights` with `atomIndices`-classed elements, or by computing the transform from molblock coords; the implementer chooses, and the test pins correctness). Lone-pair count = (valence electrons − bonds − charge − H) / 2 for O, N, S, halogens and carbanions; dummies are labeled `B`/`A`.
  - `hitTest(atoms, x, y, minRadius = 18): number | null`: nearest atom center within max(18 px, half the distance to its nearest neighbor); ties go to the nearest.
  - `<MechanismPlayer problem={MechanismProblem} onDone={(score:number)=>void} immediateFeedback={boolean} />`. Interaction: tap a lone pair (dots around an atom; tapping the atom also selects its lone pair when it has one) or a bond midpoint to set the source, then tap an atom (sink=atom), a bond (sink=bond) or a second atom (sink=new_bond between the source atom and that atom; for a bond source, the pivot rule from Task 2). Arrows draw as curved SVG paths with arrowheads; an arrow can be removed by tapping it. Buttons: "Check step", "Show next arrow", "Reveal step", "Undo". After a correct step, render the next step's SMILES.

- [ ] **Step 1: Failing tests** (`molsvg.test.ts`, Node): `renderMol` of `[OH-:1].[CH3:2][Br:3]` returns 3 atoms with distinct coordinates inside the viewBox; O has `lonePairs` 3 and Br has 3; `bonds` contains `{a:2,b:3}` at the midpoint of atoms 2 and 3 (±1 px). Review Focus 2: `hitTest` on two atoms 20 px apart, tapping 4 px from atom A, returns A; tapping 9 px from A (just short of the midpoint) returns A; a tap 60 px away from everything returns null.
- [ ] **Step 2–4:** FAIL, then implement, then PASS.
- [ ] **Step 5: Manual check:** `npm run dev`; in a 390×844 viewport the SN2 demo can be solved by taps, a wrong arrow shows feedback, and "Show next arrow" works. Record in the report what you checked.
- [ ] **Step 6: Commit** `feat(render): RDKit SVG with hit targets and arrow-pushing player`.

### Task 6: Graders and UIs for the MC / click / rank / classify / equilibrium / explain types

**Files:**
- Create: `src/engine/grade.ts` (dispatch by type; mechanism delegates to Task 3), `src/engine/grade.test.ts`, `src/modes/questions/{PickOptions,ClickAtom,Rank,Classify,Equilibrium,Explain}.tsx`, `src/modes/QuestionView.tsx`

**Interfaces:**
- Produces:
  - `type Answer` union in `grade.ts`: `{type:'pick', optionId}`, `{type:'click', maps:number[]}`, `{type:'rank', order:string[]}`, `{type:'classify', choices:Record<string,string>}`, `{type:'equilibrium', side:'left'|'right', logK:number}`, `{type:'explain', checked:boolean[]}`, `{type:'chair', chairA, chairB, moreStable}`, `{type:'newman', optionId}`, `{type:'spectro', structureId, signalToLabel:string[]}`, `{type:'mechanism', score:number}`.
  - `grade(p: Problem, a: Answer): GradeResult`.
  - `<QuestionView problem onGraded={(r: GradeResult, a: Answer)=>void} showFeedback={boolean} />`, which renders any type (chair/newman/spectro fall back to a "not yet supported" stub until Task 7).
- Rules: rank uses partial credit = fraction of adjacent pairs in correct relative order (Kendall-style over all pairs is also acceptable, but state which in the code); classify gives a per-item fraction; equilibrium is correct when the side matches AND |logK − correctLogK| ≤ 0.5, side-only is 0.5; explain score = checked/rubric length (self-graded); click_atom `any` = 1 if any selected is in `correct` and none are wrong, `all` = exact set.

- [ ] **Step 1: Failing tests:** one correct and one incorrect case per type; equilibrium `{side:'right', logK: 5.4}` vs correctLogK 5 gives 1, `{side:'right',logK:5.6}` gives 0.5, `{side:'left',logK:5}` gives 0.
- [ ] **Step 2–4:** FAIL, then implement, then PASS.
- [ ] **Step 5: Commit** `feat: graders and UIs for MC, click, rank, classify, equilibrium, explain`.

### Task 7: Chair, Newman, spectro types

**Files:**
- Create: `src/render/ChairSvg.tsx`, `src/render/NewmanSvg.tsx`, `src/modes/questions/{Chair,Newman,Spectro}.tsx`
- Modify: `src/engine/grade.ts`, `src/engine/grade.test.ts`, `src/modes/QuestionView.tsx`

**Interfaces:**
- Consumes: `ChairProblem`, `NewmanProblem`, `SpectroProblem`, `Answer`.
- Produces: `<ChairSvg placements={Partial<Record<ChairPos,string>>} onPick?={(pos:ChairPos)=>void} />` with a fixed chair drawing, C1 at the right-hand "up" carbon, numbering clockwise, and 12 visible ≥ 36 px tap targets labeled; `<NewmanSvg option={NewmanOption} />`.
- Chair grading: chairA match 0.4, chairB match 0.4, moreStable 0.2 (all-or-nothing within each part). Spectro: structure 0.5 + 0.5 × fraction of signals mapped correctly; the mapping dropdowns appear only after a structure is picked and show the labels drawn on the correct candidate (put the `Ha…` labels in the candidate's `text`, or render them next to atoms; the implementer chooses).

- [ ] **Step 1–4:** failing grader tests for each type (full, partial, zero) → implement → PASS.
- [ ] **Step 5:** Manually check each component at 390 px width. **Commit** `feat: chair, Newman, spectro question types`.

### Task 8: Transcribe Midterm 1 keys

**Files:**
- Create: `content/exam1-acidbase.json`, `content/exam1-resonance-mo.json`, `content/exam1-structure.json` (split by topic as natural)

Sources: `build/pages/Quiz_1_KEY/*`, `build/pages/PracticeQuiz1Key/*`. Read every page image (Read tool on the PNG). Transcribe **every** question and sub-part into the closest §3 type, using the key's answer. Points come from the page. `source` = `"<pdf stem> p<N> Q<x><part>"`. Parts of one question share `group`. Q7B-style Keq items use `equilibrium` with the sign convention. "Why" parts use `explain` with the key's reasoning and a 3–5 item rubric. Questions that need a drawing the app cannot grade (e.g. "draw all resonance structures") become `pick_product`-style multiple choice built from the key's drawn answer plus plausible distractors, or `explain`. Note the conversion in `explanation`.

- [ ] **Step 1:** Transcribe. Every SMILES must express what the key drew; set `needs_review: true` on anything ambiguous.
- [ ] **Step 2:** `npm run validate` exits 0.
- [ ] **Step 3:** The report lists each source question → problem ids, and every `needs_review` with its reason.
- [ ] **Step 4: Commit** `content: transcribe Midterm 1 keys`.

### Task 9: Transcribe Midterm 2 keys

Same procedure as Task 8 with `Quiz_2_KEY` and `Practice_Quiz_2` (answers are drawn on later pages; match them to their questions). Files: `content/exam2-stereo.json`, `content/exam2-conformation.json` (chair/newman), `content/exam2-spectro.json`. Chair problems use the Task 7 numbering convention (C1 = right-hand up carbon, clockwise). Spectro uses tables. Validate, report, commit `content: transcribe Midterm 2 keys`.

### Task 10: Transcribe Midterm 3 keys (mechanisms)

Same procedure with `Quiz_3_Key` (handwritten red-ink mechanisms) and `Quizzaam_3_Practice_1` (mostly unanswered: transcribe the questions, solve them yourself, and mark them `source: "Quizzaam_3_Practice p<N> Q<x>"` with `needs_review: true` because no key exists). Files: `content/exam3-rates.json` (pick_faster), `content/exam3-products.json`, `content/exam3-mechanisms.json`. Mechanisms follow the SMILES conventions (every heavy atom mapped, transferred H explicit) and must pass the validator's arrow replay. Long mechanisms (CBD → Δ9-THC → Δ8-THC) are split per elementary step exactly as the key draws them. Validate, report, commit `content: transcribe Midterm 3 keys`.

### Task 11: Reaction-sheet problems

Source: `build/pages/ALL_REACTIONS_ANSWERS/*`. For **each** reaction on the sheet, create one `mechanism` problem and one `pick_product` problem using the sheet's own substrate (`source: "ALL_REACTIONS_ANSWERS p<N> <reaction name>"`), `exam: 'final'`. Files: `content/final-alkenes.json`, `content/final-alkynes.json`, `content/final-alcohols.json`, `content/final-epoxides-carbonyls.json`. Stereo-defining outcomes (anti Br₂, syn H₂, Lindlar cis, Na/NH₃ trans, OsO₄ syn) must be encoded in `product` with stereo, and the validator's stereo-inclusive comparison must pass. For enantiomer pairs (racemic), put one enantiomer in `product`, say "racemic" in `explanation`, and for `pick_product` show the pair as one option (dot-separated SMILES with `text: "racemic"`). Reactions whose mechanism is beyond the course (e.g. OsO₄, O₃ detailed steps, hydroboration's 4-center TS) are still drawn as the textbook shows them in Klein; if uncertain, mark `needs_review`. The report lists any reaction with no problem and why. Validate, commit `content: reaction-sheet mechanisms and products`.

### Task 12: Generated variants to reach the content targets

Count the current bank by category (validator: add `--stats`, which prints counts per category: mechanism; pick_faster+pick_product+pick_reagents; acid-base/resonance/MO = topics containing `acid-base|resonance|MO`; stereo/conformation; spectroscopy). Generate variants (different substrates, same concept, mirroring the transcribed problems' style and points) until the targets in Global Constraints are met, all with `source: "generated"`. Files: `content/gen-*.json`, one per topic. Every item passes `npm run validate`. Include at least 10 `pick_reagents` items from the reaction sheet. Report the final `--stats` output. Commit `content: generated variants`.

### Task 13: App shell and modes

**Files:**
- Create: `src/modes/store.ts`, `src/modes/store.test.ts`, `src/modes/exam-builder.ts`, `src/modes/exam-builder.test.ts`, `src/modes/{Practice,Exam,Review,Audit}.tsx`
- Modify: `src/App.tsx` (tab/hash routing between the four modes; remove the demo)

**Interfaces:**
- Consumes: `loadAllProblems`, `QuestionView`, `MechanismPlayer`, `grade`.
- Produces:
  - `store.ts`: `interface AppState { version: 1; attempts: { id: string; score: number; at: number }[]; review: Record<string, { box: number; due: number }>; flags: Record<string, 'approved' | 'flagged'> }`; `loadState(): AppState` (on missing, unparseable or wrong `version`, return the default and overwrite); `saveState(s)`; `recordAttempt(s, id, score, now): AppState` (Leitner: score < 1 → box 0, due now + 10 min; else box+1, due now + [1,3,7,21] days by box, capped at 21); `dueForReview(s, now): string[]`; `topicAccuracy(s, problems): Record<string, {n:number; mean:number}>`.
  - `exam-builder.ts`: `buildExam(problems, rng: () => number, flags): { problems: Problem[]; totalPoints: number; notice?: string }`. It excludes `flags[id]==='flagged'` and `needs_review`; it picks 5–8 groups (problems sharing `group` = one multi-part question; an ungrouped problem is its own group) for 100–150 total points with mechanism points in [25%, 40%]; if impossible, it returns the best attempt plus `notice`.
- Practice: filters (exam/topic/type), immediate feedback, explanation after each answer. Exam: optional timer (minutes input), no feedback until submit, then per-question results. Review: the due queue plus a per-topic accuracy table. Audit: every `source: "generated"` problem plus every `needs_review` problem, rendered with its key revealed (mechanisms show every step's arrows), with Approve / Flag buttons stored in `flags`.

- [ ] **Step 1: Failing tests:** Review Focus 4: `localStorage` holding `"{garbage"` and `{"version":0}` both give a default state with no throw. `recordAttempt` box/due math for score 1 then 0. Review Focus 5: `buildExam` with 3 problems totalling 30 pts returns those 3 plus a `notice`; on a seeded rich pool it returns 100–150 pts, 5–8 groups and a mechanism share within [0.25, 0.40]; flagged ids are never included.
- [ ] **Step 2–4:** FAIL, then implement, then PASS. Manually check all four modes at 390 px.
- [ ] **Step 5: Commit** `feat: practice, exam, review, audit modes`.

---

## Notes for the controller
- Content tasks (8–12) and the final review: use the most capable model. Tasks 1, 4 and 6: a mid-tier model. Tasks 2, 3, 5, 7 and 13: a mid-tier model, escalating if needed.
- Content task reviewers must open the cited page images and spot-check at least 5 transcribed items against them, plus every mechanism's arrows.
