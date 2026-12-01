// Run all scenarios on all tuning variants with constants from a tune JSON (or the
// current source values): node tools/check-params.mjs [file.json]
import fs from 'node:fs';
import { TUNING, JUMP } from '../src/controller.js';
import { S, VARIANT } from './sim-test.mjs';
import { VARIANTS } from './variants.mjs';
if (process.argv[2]) {
  const p = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
  for (const [k, v] of Object.entries(p)) { if (k.startsWith('J.')) JUMP[k.slice(2)] = v; else TUNING[k] = v; }
}
for (const v of VARIANTS) {
  Object.assign(VARIANT, v);
  const out = [];
  for (const [name, fn] of Object.entries(S)) { const r = await fn(true); out.push(`${name}:${r.falls ? 'FALL@' + r.firstFall : 'ok'}`); }
  console.log(JSON.stringify(v), out.join(' '));
}
