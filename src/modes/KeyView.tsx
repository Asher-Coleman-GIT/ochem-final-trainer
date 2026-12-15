import type { ChairPos, MechanismProblem, Option, Problem, Step } from '../engine/types';
import SmilesView, { ReactionView } from './questions/SmilesView';
import ArrowLayer from '../render/ArrowLayer';
import type { RenderedMol } from '../render/molsvg';
import ClickAtom from './questions/ClickAtom';
import Chair from './questions/Chair';
import Newman from './questions/Newman';
import Spectro from './questions/Spectro';
import { seededShuffle } from '../engine/shuffle';

const noop = () => {};
const keyBox = { border: '2px solid #16a34a', background: '#f0fdf4' } as const;

const keyArrows = (arrows: Step['arrows']) => (mol: RenderedMol) =>
  <ArrowLayer mol={mol} arrows={arrows.map((arrow) => ({ arrow, tone: 'key' as const }))} selected={null} />;

/** Every step of a mechanism key: structure (with lone pairs) and the key's arrows, read-only. */
function MechanismKey({ p }: { p: MechanismProblem }) {
  const last = p.steps.length - 1;
  const branches = p.steps.flatMap((s, n) => (s.branches ?? []).map((b, k) => ({ n, k, b, from: s })));
  return (
    <ol style={{ paddingLeft: 20, margin: 0 }}>
      {p.steps.map((s, i) => (
        <li key={i} style={{ margin: '8px 0' }} data-step={i}>
          <div className="muted">{i < last ? `Step ${i + 1}${s.label ? ` · ${s.label}` : ''}` : 'Final species'}
            {s.alternates?.length ? ` · ${s.alternates.length} alternate depiction(s) accepted` : ''}
            {s.branches?.length ? ` · ${s.branches.length} alternative path(s) accepted` : ''}</div>
          <SmilesView smiles={s.smiles} width={360} height={260} lonePairs overlay={keyArrows(s.arrows)} />
          {s.hint && <div className="muted" style={{ fontSize: 13 }}>Hint: {s.hint}</div>}
        </li>
      ))}
      <li style={{ listStyle: 'none', marginTop: 4 }}><span className="muted">Stated product SMILES:</span> <code style={{ wordBreak: 'break-all' }}>{p.product}</code></li>
      {branches.map(({ n, k, b, from }) => {
        const chain: Step[] = [{ ...from, arrows: b.arrows }, ...b.steps];
        return (
          <li key={`b${n}-${k}`} style={{ listStyle: 'none', marginTop: 12, borderLeft: '3px solid #93c5fd', paddingLeft: 8 }} data-branch={`${n}-${k}`}>
            <div><strong>Alternative path {k + 1} from step {n + 1}</strong></div>
            {chain.map((s, j) => (
              <div key={j} style={{ margin: '6px 0' }}>
                <div className="muted">{j < chain.length - 1 ? `Step ${n + j + 1}${s.label ? ` · ${s.label}` : ''}` : 'Final species'}</div>
                <SmilesView smiles={s.smiles} width={300} height={200} lonePairs overlay={keyArrows(s.arrows)} />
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
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 8 }}>
      {seededShuffle(options, seed).map((o, i) => (
        <div key={o.id} data-option={o.id} style={{ border: '1px solid #d1d5db', borderRadius: 8, padding: 4, ...(o.id === correct ? keyBox : {}), ...(o.id === chosen && o.id !== correct ? { borderColor: '#dc2626', borderWidth: 2 } : {}) }}>
          <div style={{ fontWeight: 600, fontSize: 13 }}>{String.fromCharCode(65 + i)} · {o.id === correct ? '✓ key' : 'distractor'}{o.id === chosen ? ' · your pick' : ''}</div>
          {o.smiles && <SmilesView smiles={o.smiles} width={220} height={150} />}
          {o.text && <div>{o.text}</div>}
        </div>
      ))}
    </div>
  );
}

const placements = (m: Partial<Record<ChairPos, string>>) =>
  Object.entries(m).filter(([, v]) => v).map(([k, v]) => `C${k.slice(0, 1)}-${k.slice(1)}: ${v}`).join(', ') || '(none)';

/** Read-only rendering of a problem's answer key (Audit; Exam results pass the student's `chosen` option). */
export default function KeyView({ problem: p, chosen }: { problem: Problem; chosen?: string }) {
  switch (p.type) {
    case 'mechanism': return <MechanismKey p={p} />;
    case 'pick_faster': return <Options options={p.options} correct={p.correct} seed={p.id} chosen={chosen} />;
    case 'pick_product':
      return (<div>
        <SmilesView smiles={p.reactant} width={300} height={170} />
        <p style={{ textAlign: 'center', margin: 4 }}>↓ {p.reagents}</p>
        <Options options={p.options} correct={p.correct} seed={p.id} chosen={chosen} />
      </div>);
    case 'pick_reagents':
      return (<div>
        <div className="row" style={{ justifyContent: 'center' }}>
          <div style={{ flex: '1 1 140px' }}><SmilesView smiles={p.start} width={300} height={170} /></div>
          <span style={{ fontSize: 24 }}>→</span>
          <div style={{ flex: '1 1 140px' }}><SmilesView smiles={p.target} width={300} height={170} /></div>
        </div>
        <Options options={p.options} correct={p.correct} seed={p.id} chosen={chosen} />
      </div>);
    case 'click_atom':
      return (<div>
        <ClickAtom smiles={p.smiles} mode={p.mode} locked correct={p.correct} onSubmit={noop} />
        <div className="muted">Key atoms (green), mode “{p.mode}”: maps {p.correct.join(', ')}</div>
      </div>);
    case 'rank':
      return (<div>
        <div className="muted">Key order ({p.direction}):</div>
        <ol>{p.correctOrder.map((id) => {
          const it = p.items.find((x) => x.id === id);
          return <li key={id}>{it?.text ?? id}{it?.smiles && <SmilesView smiles={it.smiles} width={220} height={140} />}</li>;
        })}</ol>
      </div>);
    case 'classify':
      return (<div>
        {p.smiles && <div className="row">{p.smiles.map((s, i) => <div key={i} style={{ flex: '1 1 200px' }}><SmilesView smiles={s} width={300} height={200} /></div>)}</div>}
        <table className="simple"><tbody>{p.items.map((it) => (
          <tr key={it.id}><td>{it.label}</td><td><strong style={{ color: '#166534' }}>{it.correct}</strong> <span className="muted">of {it.choices.join(' / ')}</span></td></tr>
        ))}</tbody></table>
      </div>);
    case 'equilibrium':
      return (<div>
        <ReactionView reaction={p.reaction} />
        <p>pKa left acid {p.pKaLeft}, right acid {p.pKaRight} → key: favors <strong>{p.correctSide}</strong>, log K = <strong>{p.correctLogK > 0 ? '+' : ''}{p.correctLogK}</strong></p>
      </div>);
    case 'chair':
      return (<div>
        <Chair problem={p} locked reveal onSubmit={noop} />
        <div className="muted">Chair A: {placements(p.chairA)} · Chair B: {placements(p.chairB)} · more stable: <strong>{p.moreStable}</strong></div>
      </div>);
    case 'newman': return <Newman problem={p} locked correctId={p.correct} onSubmit={noop} />;
    case 'spectro': return <Spectro problem={p} locked reveal onSubmit={noop} />;
    case 'explain':
      return (<div>
        <p style={{ whiteSpace: 'pre-wrap' }}><strong>Key:</strong> {p.keyAnswer}</p>
        <ul>{p.rubric.map((r, i) => <li key={i}>{r}</li>)}</ul>
      </div>);
  }
}
