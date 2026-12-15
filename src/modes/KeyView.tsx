import type { ChairPos, MechanismProblem, Option, Problem, Step } from '../engine/types';
import SmilesView, { ReactionView, optionGridClass, optionPlus, optionRowMax } from './questions/SmilesView';
import ArrowLayer from '../render/ArrowLayer';
import type { RenderedMol } from '../render/molsvg';
import ClickAtom from './questions/ClickAtom';
import Chair from './questions/Chair';
import Newman from './questions/Newman';
import Spectro from './questions/Spectro';
import { structureCaption } from './questions/Classify';
import { displayOrder } from './option-order';

const noop = () => {};

const keyArrows = (arrows: Step['arrows']) => (mol: RenderedMol) =>
  <ArrowLayer mol={mol} arrows={arrows.map((arrow) => ({ arrow, tone: 'key' as const }))} selected={null} />;

/** Every step of a mechanism key: structure (with lone pairs) and the key's arrows, read-only. */
function MechanismKey({ p }: { p: MechanismProblem }) {
  const last = p.steps.length - 1;
  const branches = p.steps.flatMap((s, n) => (s.branches ?? []).map((b, k) => ({ n, k, b, from: s })));
  return (
    <ol className="key-steps">
      {p.steps.map((s, i) => (
        <li key={i} data-step={i}>
          <div className="key-step-label">{i < last ? `Step ${i + 1}${s.label ? ` · ${s.label}` : ''}` : 'Final species'}
            {s.alternates?.length ? ` · ${s.alternates.length} alternate depiction(s) accepted` : ''}
            {s.branches?.length ? ` · ${s.branches.length} alternative path(s) accepted` : ''}</div>
          <SmilesView smiles={s.smiles} width={360} height={260} lonePairs maxScale={1.15} overlay={keyArrows(s.arrows)} />
          {s.hint && <div className="caption">Hint: {s.hint}</div>}
        </li>
      ))}
      <li className="key-note"><span className="caption">Stated product SMILES:</span> <code className="break">{p.product}</code></li>
      {branches.map(({ n, k, b, from }) => {
        const chain: Step[] = [{ ...from, arrows: b.arrows }, ...b.steps];
        return (
          <li key={`b${n}-${k}`} className="key-branch" data-branch={`${n}-${k}`}>
            <div className="h-sec">Alternative path {k + 1} from step {n + 1}</div>
            {chain.map((s, j) => (
              <div key={j} className="key-branch-step">
                <div className="key-step-label">{j < chain.length - 1 ? `Step ${n + j + 1}${s.label ? ` · ${s.label}` : ''}` : 'Final species'}</div>
                <SmilesView smiles={s.smiles} width={300} height={200} lonePairs maxScale={1.15} overlay={keyArrows(s.arrows)} />
              </div>
            ))}
          </li>
        );
      })}
    </ol>
  );
}

/** Options in the same seeded order and letters the student saw; `chosen` marks the student's pick (Exam results). */
function Options({ options, correct, seed, chosen }: { options: Option[]; correct: string; seed: string; chosen?: string }) {
  return (
    <div className={optionGridClass(options)}>
      {displayOrder(options, seed).map((o, i) => (
        <div key={o.id} data-option={o.id} className={`opt opt-static${o.id === correct ? ' opt-key' : ''}${o.id === chosen && o.id !== correct ? ' opt-wrong' : ''}`}>
          <span className="opt-head">
            <span className="opt-letter">{String.fromCharCode(65 + i)}</span>
            {o.id === correct ? <span className="badge badge-ok">✓ key</span> : <span className="caption">distractor</span>}
            {o.id === chosen && <span className={`badge ${o.id === correct ? 'badge-ok' : 'badge-bad'}`}>your pick</span>}
          </span>
          {o.smiles && <SmilesView smiles={o.smiles} width={220} height={150} rowMax={optionRowMax(options.length)} plus={optionPlus(o, options)} />}
          {o.text && <span className="opt-text">{o.text}</span>}
        </div>
      ))}
    </div>
  );
}

const placements = (m: Partial<Record<ChairPos, string>>) =>
  Object.entries(m).filter(([, v]) => v).map(([k, v]) => `C${k.slice(0, 1)}-${k.slice(1)}: ${v}`).join(', ') || '(none)';

/** Read-only rendering of a problem's answer key (Exam results pass the student's `chosen` option). */
export default function KeyView({ problem, chosen }: { problem: Problem; chosen?: string }) {
  // Read-only: the reused question widgets' Submit rows and tap instructions are hidden by .key-view CSS.
  return <div className="key-view"><KeyBody p={problem} chosen={chosen} /></div>;
}

function KeyBody({ p, chosen }: { p: Problem; chosen?: string }) {
  switch (p.type) {
    case 'mechanism': return <MechanismKey p={p} />;
    case 'pick_faster': return <Options options={p.options} correct={p.correct} seed={p.id} chosen={chosen} />;
    case 'pick_product':
      return (<div>
        <SmilesView smiles={p.reactant} width={300} height={170} plus />
        <p className="rxn-reagents">↓ {p.reagents}</p>
        <Options options={p.options} correct={p.correct} seed={p.id} chosen={chosen} />
      </div>);
    case 'pick_reagents':
      return (<div>
        <div className="rxn">
          <div className="rxn-mol"><SmilesView smiles={p.start} width={300} height={170} /></div>
          <span className="rxn-arrow">→</span>
          <div className="rxn-mol"><SmilesView smiles={p.target} width={300} height={170} /></div>
        </div>
        <Options options={p.options} correct={p.correct} seed={p.id} chosen={chosen} />
      </div>);
    case 'click_atom':
      return (<div>
        <ClickAtom smiles={p.smiles} mode={p.mode} locked correct={p.correct} onSubmit={noop} />
        <div className="caption">Key atoms (green), mode “{p.mode}”: maps <span className="mono">{p.correct.join(', ')}</span></div>
      </div>);
    case 'rank':
      return (<div>
        <div className="caption">Key order ({p.direction}):</div>
        <ol className="key-rank">{p.correctOrder.map((id) => {
          const it = p.items.find((x) => x.id === id);
          return <li key={id}>{it?.text ?? id}{it?.smiles && <SmilesView smiles={it.smiles} width={220} height={140} />}</li>;
        })}</ol>
      </div>);
    case 'classify':
      return (<div>
        {p.smiles && <div className="mol-row">{p.smiles.map((s, i, all) => (
          <figure key={i} className="mol-cell"><SmilesView smiles={s} width={300} height={200} />
            {structureCaption(i, all.length) && <figcaption className="caption mol-caption">{structureCaption(i, all.length)}</figcaption>}</figure>
        ))}</div>}
        <table className="simple"><tbody>{p.items.map((it) => (
          <tr key={it.id}><td>{it.label}</td><td><strong className="tone-strong">{it.correct}</strong> <span className="muted">of {it.choices.join(' / ')}</span></td></tr>
        ))}</tbody></table>
      </div>);
    case 'equilibrium':
      return (<div>
        <ReactionView reaction={p.reaction} />
        <p className="pka-line">pKa left acid <span className="num">{p.pKaLeft}</span>, right acid <span className="num">{p.pKaRight}</span> → key: favors <strong>{p.correctSide}</strong>, log K = <strong className="num">{p.correctLogK > 0 ? '+' : ''}{p.correctLogK}</strong></p>
      </div>);
    case 'chair':
      return (<div>
        <Chair problem={p} locked reveal onSubmit={noop} />
        <div className="caption">Chair A: {placements(p.chairA)} · Chair B: {placements(p.chairB)} · more stable: <strong>{p.moreStable}</strong></div>
      </div>);
    case 'newman': return <Newman problem={p} locked correctId={p.correct} onSubmit={noop} />;
    case 'spectro': return <Spectro problem={p} locked reveal onSubmit={noop} />;
    case 'explain':
      return (<div>
        <p className="prompt"><strong>Key:</strong> {p.keyAnswer}</p>
        <ul>{p.rubric.map((r, i) => <li key={i}>{r}</li>)}</ul>
      </div>);
  }
}
