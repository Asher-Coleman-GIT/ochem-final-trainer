# OChem Final Trainer — Build Spec (CHEM 2311, U of U, Fall 2026)

Goal: a local, single-user practice app for the CHEM 2311 final. It mirrors the course's quizzes
("Quizzzaaams") in question style and point weighting, with interactive arrow-pushing as the core feature.
Textbook: Klein & Starkey, *Organic Chemistry*, 5th ed.

Correctness of chemistry content matters more than UI polish. A wrong answer key is worse than a missing problem.

---

## 1. Source material (`source/`)

| File | What it is | Exam |
|---|---|---|
| `Quiz_1_KEY.pdf` | Graded key with worked answers | Midterm 1 |
| `PracticeQuiz1Key.pdf` | Practice + key (answers are handwritten / drawn) | Midterm 1 |
| `Quiz_2_KEY.pdf` | Key | Midterm 2 |
| `Practice_Quiz_2.pdf` | Practice (answers drawn on later pages) | Midterm 2 |
| `Quiz_3_Key.pdf` | Scanned key, handwritten red-ink mechanisms | Midterm 3 |
| `Quizzaam_3_Practice_1.pdf` | Practice, mostly unanswered | Midterm 3 |
| `ALL_REACTIONS_ANSWERS.pdf` | Instructor's reaction summary sheet (alkenes, alkynes, alcohols, epoxides, carbonyls, oxidations, Grignard/acetylide) | Final scope |

**Important:** almost all chemistry in these PDFs is drawn (ChemDraw or handwriting), so text extraction loses it.
Rasterize every page (`pdftoppm -r 150 -png`) and read the page images. Do not trust extracted text for structures.

---

## 2. Content scope

### Midterm 1: structure, bonding, acid/base
- Resonance structures and resonance hybrids (e.g., enamines, phenoxides, conjugate bases into carbonyls)
- Nucleophilic site prediction (which carbon of an enamine attacks E⁺; which enamine is more nucleophilic)
- Equilibrium direction from pKa; Keq magnitude = 10^ΔpKa, with sign convention (+ right / − left), as in Quiz 1 Q7B
- Most acidic proton; strongest base; which site gets mono-protonated (sp² vs sp³ O, aromatic N lone pair in vs out of π system)
- Hybridization (incl. allene geometry)
- MO diagrams: allyl cation FMOs, C=O σ/π/π*/σ*, HOMO/LUMO, node counts
- Aromaticity and stability rankings (benzene vs cyclohexadienes vs cyclohexene)
- Functional group identification on drug molecules (amoxicillin, warfarin, etc.)

### Midterm 2: stereochemistry, conformations, spectroscopy
- Chair conformations: draw both chairs, pick the more stable one, axial/equatorial, A-values, anomeric-type effects (Quiz 2 KEY Q1–2)
- Newman projections: most stable conformer about a given bond; gauche/anti interactions
- Stereo relationships: enantiomers / diastereomers / constitutional isomers / conformers / identical; consequences (same mp/bp? optical rotation of 90:10 or 70:30 mixtures?)
- Chirality of meso/symmetric compounds (myo-inositol and its bis-phosphate)
- R/S assignment; drawing a named stereoisomer (e.g., (1R,2S)-p-hydroxynorephedrine)
- Heat of combustion / alkene stability ranking (C5H10 isomers)
- Structure from data: molecular formula and MS (M, M+1, fragment m/z), ¹³C, ¹H shifts/multiplicity/integration, assigning Ha, Hb…; splitting trees (n+1, J values)

### Midterm 3: substitution, elimination, rearrangements (heavy on mechanism)
- "Circle the faster reaction" pairs: SN1/SN2/E1/E2 rates by substrate, leaving group, nucleophile, carbocation stabilization (allylic, benzylic, oxocarbenium, EDG vs EWG), solvent
- "Circle the major product" from 4–5 options, including multistep sequences
- E2 stereo requirements on cyclohexanes (anti-periplanar, menthyl vs neomenthyl chloride), Zaitsev vs Hofmann (KOtBu)
- Carbocation rearrangements: 1,2-hydride, 1,2-alkyl (Meerwein / ring expansion)
- Kinetic isotope effect reasoning (E2 vs E1)
- Halonium ions: anti addition, neighboring-group effects (α-pinene → 2,6-dibromobornane)
- Long arrow-pushing mechanisms (CBD → Δ9-THC → Δ8-THC; HBr/NaH isomerization; acid-catalyzed cyclizations; TsCl → NaH → HBr → NaOMe sequences)

### Added for the final: alkynes and alcohols (+ the rest of `ALL_REACTIONS_ANSWERS.pdf`)
- Alkenes: H₂SO₄/H₂O, hydroboration-oxidation, HBr ± peroxide, Br₂ (anti), Br₂/H₂O → halohydrin → epoxide, H₂ Pd/C (syn), mCPBA, O₃/Me₂S, OsO₄/NMO
- Alkynes: hydration (Markovnikov enol → ketone), hydroboration (→ aldehyde), deprotonation (pKa ~25) + alkylation, H₂ Pd/C, Lindlar (cis), Na/NH₃ (trans)
- Alcohols: TsCl/pyridine, PBr₃, SOCl₂, E2 from tosylates (Zaitsev/Hofmann), acid dehydration (E1), HBr SN1 with shifts, Swern vs Jones oxidation (hydrate explanation)
- Epoxides: acid opening at the more substituted C; basic/neutral nucleophiles at the less hindered C
- Carbonyls: NaBH₄ vs LiAlH₄ selectivity, Grignard (incl. double addition to esters), acetylide addition

Treat `ALL_REACTIONS_ANSWERS.pdf` as the authority on which reactions are in scope. If a topic is ambiguous, ask Asher; don't guess.

---

## 3. Question types (`type` field in the problem JSON)

| type | Interaction | Covers |
|---|---|---|
| `mechanism` | Click-to-push arrows step by step (see §4) | Midterm 3 + all reactions |
| `pick_faster` | Choose A or B from two rendered reactions | Midterm 3 Q1 style |
| `pick_product` | Choose 1 of 4–5 rendered products | Midterm 3 Q6 style, reaction sheet |
| `pick_reagents` | Choose a reagent set that achieves A → B | Synthesis / reaction sheet |
| `click_atom` | Click an atom or H on a structure | Most acidic H, protonation site, nucleophilic C, stereocenters |
| `rank` | Drag to order | Acidity, basicity, stability, heat of combustion |
| `classify` | Dropdown | Stereo relationship, hybridization, R/S, chiral yes/no, functional groups |
| `equilibrium` | Pick a side, then enter numeric Keq (±10^x) | pKa questions; tolerance ±0.5 log units |
| `chair` | Place substituents on an SVG chair template (12 positions, ax/eq); app checks both chairs and the "more stable" pick | Midterm 2 |
| `newman` | Pick the most stable Newman projection from rendered options | Midterm 2 |
| `spectro` | Given formula/MS/¹³C/¹H table, pick the structure from candidates, then map each ¹H signal to a labeled H via dropdowns | Midterm 2 Q5 style |
| `explain` | Free text, then reveal the key's reasoning plus a 3–5 item rubric checklist for self-grading | "Why" parts (KIE, menthyl selectivity, Mandelonitrile pKa, MO arguments) |

Every problem has: `id`, `exam` (1/2/3/final), `topic` tags, `points`, `source` (`"Quiz_3_Key p2 Q2"` or `"generated"`), `explanation`, `difficulty`.

Spectra: render ¹H/¹³C as tables of shift / multiplicity / integration (no simulated spectrum images needed).

---

## 4. Arrow-pushing engine

**Rendering:** RDKit.js (`@rdkit/rdkit`, WASM). Use atom-mapped SMILES so each atom keeps an ID across steps. Draw with `MolDraw2D` SVG output, then overlay invisible hit targets on atoms and bonds using the coordinates RDKit returns. Show lone pairs and formal charges explicitly (render lone-pair dots on heteroatoms that matter to the step).

**Arrow model:**
```ts
type ElectronSource = { kind: 'lone_pair', atom: number } | { kind: 'bond', atoms: [number, number] };
type ElectronSink   = { kind: 'atom', atom: number }        // bond breaks onto atom / LG leaves
                    | { kind: 'new_bond', atoms: [number, number] }  // forms a bond
                    | { kind: 'bond', atoms: [number, number] };     // π bond formation onto existing σ
type Arrow = { from: ElectronSource; to: ElectronSink };
type Step = {
  smiles: string;            // atom-mapped species before this step (all reactants, dot-separated)
  arrows: Arrow[];           // order-insensitive set
  label?: string;            // "protonation", "1,2-hydride shift", "loss of LG"...
  hint?: string;
};
```
- Grading: the user's arrow set must equal the key's set (order-insensitive). Allow `alternates: Arrow[][]` for steps with more than one accepted depiction.
- Common-error feedback: detect arrows starting at an atom instead of a lone pair or bond, arrows pointing backwards (nucleophile ← electrophile), and a missing proton-transfer arrow. Give a specific message for each.
- After a correct step, render the next intermediate. Offer "show next arrow" hints and a full-answer reveal. Scoring gives partial credit per step.
- Generic base/acid: allow `B:` and `H–A` / `H₃O⁺` pseudo-species so proton transfers don't need explicit counterions.

**Content validation script (required, runs in CI/test):**
1. Every SMILES parses in RDKit and is charge-balanced against the step before it.
2. Applying the arrows to step *n* (bond-order and formal-charge bookkeeping) reproduces step *n+1*'s connectivity. Fail loudly on any mismatch; this catches wrong answer keys.
3. The final step matches the problem's stated product (canonical SMILES comparison, stereo included).
4. `pick_product` / `pick_faster` options are all valid molecules, and exactly one is marked correct.

---

## 5. Modes
- **Practice:** filter by exam / topic / type; immediate feedback; explanation after each answer.
- **Exam:** builds a mixed set weighted like the real quizzes (100–150 pts, 5–8 multi-part questions, ~⅓ mechanism points), with an optional timer; feedback only at the end.
- **Review:** missed items resurface (simple spaced repetition, localStorage); per-topic accuracy table.
- **No Audit mode.** It was retired once every generated problem had been independently checked (Dec 2026). Exam and Review exclude only problems marked `needs_review: true` in content. Don't rebuild an approve/flag UI; resolve an unverified item in content (fix it, or delete it), asking Asher when the answer is genuinely theirs to decide.

---

## 6. Content-building process
1. Rasterize all PDFs and transcribe **every** question from the keys into JSON first (`source` = file + page + Q#). Use the key's answer. Where the key is handwritten and ambiguous, set `needs_review: true` rather than guessing.
2. For each reaction on `ALL_REACTIONS_ANSWERS.pdf`, create one `mechanism` problem and one `pick_product` problem, using the sheet's own substrates.
3. Generate variants (different substrates, same concept) to reach roughly: 60+ mechanisms, 40 product/faster/reagent MC, 30 acid-base/resonance/MO, 30 stereo/conformation, 10 spectroscopy. Every generated item goes through the §4 validator and an independent re-solve of its key (another agent solves it before looking at the key) before it ships; anything uncertain gets `needs_review: true`.
4. Keep the problem bank in `content/*.json`, one file per topic, separate from the code.

---

## 7. Stack and layout
- Vite + React + TypeScript, no backend; state in localStorage; runs with `npm run dev`. Must work on a phone browser (tap targets ≥ 36 px on atoms).
- `src/engine/` (arrow model, grading, validator), `src/render/` (RDKit wrapper, chair/Newman SVG), `src/modes/`, `content/`, `scripts/validate-content.ts`, `source/` (PDFs, read-only).
- Tests: Vitest for grading logic; the content validator runs as `npm run validate`.

## 8. Build order
1. RDKit rendering + click targets + arrow drawing on one hard-coded SN2.
2. Mechanism grading + validator script.
3. Transcribe the three quiz keys.
4. MC/click/rank/classify types.
5. Chair, Newman, spectro types.
6. Reaction-sheet mechanisms + generated variants (independently re-solved; see §6).
7. Exam / Review modes.
