// Prints pgTAP asserts for tests/unit/status-cases.ts so SQL and TS status rules share cases.
// Usage: node scripts/gen-status-cases.mjs tests/unit/status-cases.ts
import { readFileSync } from 'node:fs';
const src = readFileSync(process.argv[2], 'utf8');
const arr = src.slice(src.indexOf('= [') + 2, src.lastIndexOf(']') + 1).replace(/(\w+):/g, '"$1":').replace(/'/g, '"');
const cases = (0, eval)("(" + src.slice(src.indexOf("= [") + 2, src.lastIndexOf("]") + 1) + ")");
const q = (v) => (v === null ? 'null' : `'${v}'::date`);
for (const c of cases) {
  console.log(`select is(public.status_for(${q(c.today)}, ${q(c.endsOn)}, ${c.graceDays}, ${c.balancePaise}, ${c.frozen ? q(c.frozen.from) : 'null'}, ${c.frozen ? q(c.frozen.to) : 'null'}), '${c.want}', 'status: ${c.name}');`);
}
console.error(cases.length);
