export type Exam = 1 | 2 | 3 | 'final';
export interface ProblemBase {
  id: string; exam: Exam; topic: string[]; points: number;
  source: string;            // "Quiz_3_Key p2 Q2" | "generated"
  explanation: string; difficulty: 1 | 2 | 3;
  prompt: string;            // question text shown to the user (markdown-lite)
  group?: string;            // parts of one multi-part source question share a group id
  part?: number;             // optional explicit order of this part within its group (else parsed from `source`)
  family?: string;           // items that would give each other's answer away (same reaction/substrate); an exam holds at most one
  needs_review?: boolean;
}
// Arrow model: verbatim from CLAUDE.md §4
export type ElectronSource = { kind: 'lone_pair'; atom: number } | { kind: 'bond'; atoms: [number, number] };
export type ElectronSink = { kind: 'atom'; atom: number } | { kind: 'new_bond'; atoms: [number, number] } | { kind: 'bond'; atoms: [number, number] };
export interface Arrow { from: ElectronSource; to: ElectronSink }
export interface Step {
  smiles: string; arrows: Arrow[]; alternates?: Arrow[][]; label?: string; hint?: string;
  /**
   * Other accepted arrow sets that lead to a different (non-isomorphic) intermediate. Applying
   * `branch.arrows` to this step's smiles gives `branch.steps[0].smiles`; `branch.steps` continues to a
   * terminal step (arrows []) containing the product, with as many steps as the main path has left.
   * Not allowed inside a branch's own steps.
   */
  branches?: StepBranch[];
}
export interface StepBranch { arrows: Arrow[]; steps: Step[] }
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
