import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { getRDKit } from '../src/engine/rdkit';
import { validateBank } from '../src/engine/validate';
import type { Problem } from '../src/engine/types';

async function main() {
  const dir = join(process.cwd(), 'content');
  const problems: Problem[] = [];
  const errors: string[] = [];
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.json')).sort()) {
    try {
      const data = JSON.parse(readFileSync(join(dir, f), 'utf8'));
      if (!Array.isArray(data)) errors.push(`${f}: top level must be an array of problems`);
      else problems.push(...(data as Problem[]));
    } catch (e) {
      errors.push(`${f}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  const rd = await getRDKit();
  errors.push(...validateBank(rd, problems));
  if (errors.length) {
    for (const e of errors) console.error(`✗ ${e}`);
    console.error(`\n${errors.length} error(s) in ${problems.length} problems`);
    process.exit(1);
  }
  console.log(`✓ ${problems.length} problems valid`);
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
