// Self-check for lib/overtimeRules.ts. Run:
//   npx tsc lib/overtimeRules.ts scripts/check-overtime-rules.ts --outDir /tmp/otc --module commonjs --target es2019 --esModuleInterop && node /tmp/otc/scripts/check-overtime-rules.js
import assert from 'assert';
import { computeOvertime } from '../lib/overtimeRules';

const cases: [string, string, { meal: number; paid: number; nd: number }][] = [
  ['17:00', '19:52', { meal: 0, paid: 2.75, nd: 0 }],    // 2h52m rounds down, under 4h so no meal break
  ['19:00', '23:00', { meal: 0, paid: 4, nd: 1 }],       // exactly 4h: no meal break
  ['17:00', '21:15', { meal: 60, paid: 3.25, nd: 0 }],   // covers 6–7 PM fully
  ['18:30', '23:00', { meal: 30, paid: 4, nd: 1 }],      // covers half of 6–7 PM
  ['20:00', '22:31', { meal: 0, paid: 2.5, nd: 0.5 }],   // 31 min of ND rounds down to 0.50
  ['19:30', '06:08', { meal: 8, paid: 10.5, nd: 8 }],    // overnight; 8 min of 6–7 AM next day
  ['00:00', '07:30', { meal: 60, paid: 6.5, nd: 6 }],
  ['22:00', '22:00', { meal: 0, paid: 0, nd: 0 }],       // zero length
];
for (const [s, e, want] of cases) {
  const got = computeOvertime(s, e);
  assert.deepStrictEqual({ meal: got.mealBreakMinutes, paid: got.paidHours, nd: got.nightDiffHours }, want, `${s}-${e}`);
}
console.log(`overtime rules: ${cases.length} cases pass`);
