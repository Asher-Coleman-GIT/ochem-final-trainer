import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { getRDKit } from '../src/engine/rdkit';
import { validateBank } from '../src/engine/validate';
import { validateReactions } from '../src/engine/reactions';
import type { Problem } from '../src/engine/types';
import { isProblemFile } from '../src/engine/content-files';

/** Content-target categories (CLAUDE.md §6.3). Each problem counts in the FIRST matching category. */
const CATEGORIES: { name: string; target: number; match: (p: Problem) => boolean }[] = [
  { name: 'mechanism', target: 60, match: (p) => p.type === 'mechanism' },
  { name: 'product/faster/reagent MC', target: 40, match: (p) => ['pick_product', 'pick_faster', 'pick_reagents'].includes(p.type) },
  { name: 'spectroscopy', target: 10, match: (p) => p.type === 'spectro' || p.topic.some((t) => /^(spectroscopy|nmr|mass-spec|ir)$/.test(t)) },
  { name: 'acid-base/resonance/MO', target: 30, match: (p) => p.topic.some((t) => /acid-base|resonance|^mo-|^mo$/.test(t)) },
  { name: 'stereo/conformation', target: 30, match: (p) => p.topic.some((t) => /stereo|conformation|chair|newman|chirality|r-s/.test(t)) },
];

function printStats(problems: Problem[]) {
  const counts = new Map<string, number>();
  const gen = new Map<string, number>();
  const byType = new Map<string, number>();
  for (const p of problems) {
    byType.set(p.type, (byType.get(p.type) ?? 0) + 1);
    const c = CATEGORIES.find((k) => k.match(p))?.name ?? 'other';
    counts.set(c, (counts.get(c) ?? 0) + 1);
    if (p.source === 'generated') gen.set(c, (gen.get(c) ?? 0) + 1);
  }
  console.log(`Problems: ${problems.length} (generated ${problems.filter((p) => p.source === 'generated').length})`);
  console.log('By category (first match wins):');
  for (const k of [...CATEGORIES, { name: 'other', target: 0 }]) {
    const n = counts.get(k.name) ?? 0;
    const mark = k.target ? (n >= k.target ? '✓' : '✗') : ' ';
    console.log(`  ${mark} ${k.name.padEnd(28)} ${String(n).padStart(4)}${k.target ? ` / ${k.target}` : ''}  (generated ${gen.get(k.name) ?? 0})`);
  }
  console.log('By type: ' + [...byType].sort().map(([t, n]) => `${t} ${n}`).join(', '));
}

async function main() {
  const dir = join(process.cwd(), 'content');
  const problems: Problem[] = [];
  const errors: string[] = [];
  for (const f of readdirSync(dir).filter(isProblemFile).sort()) {
    try {
      const data = JSON.parse(readFileSync(join(dir, f), 'utf8'));
      if (!Array.isArray(data)) errors.push(`${f}: top level must be an array of problems`);
      else problems.push(...(data as Problem[]));
    } catch (e) {
      errors.push(`${f}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  if (process.argv.includes('--stats')) printStats(problems);
  const rd = await getRDKit();
  errors.push(...validateBank(rd, problems));
  // Reaction reference (content/reactions.json): not a problem file; its practice links must resolve.
  let reactions = 0;
  try {
    const rx = JSON.parse(readFileSync(join(dir, 'reactions.json'), 'utf8'));
    reactions = Array.isArray(rx) ? rx.length : 0;
    errors.push(...validateReactions(rd, rx, new Set(problems.map((p) => p.id))));
  } catch (e) {
    errors.push(`reactions.json: ${e instanceof Error ? e.message : String(e)}`);
  }
  if (errors.length) {
    for (const e of errors) console.error(`✗ ${e}`);
    console.error(`\n${errors.length} error(s) in ${problems.length} problems`);
    process.exit(1);
  }
  console.log(`✓ ${problems.length} problems valid; ${reactions} reaction-sheet entries valid`);
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
