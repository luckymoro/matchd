// Run all scenarios with constants from a tune JSON: node tools/check-params.mjs <file.json>
import fs from 'node:fs';
import { TUNING, JUMP } from '../src/controller.js';
import { S } from './sim-test.mjs';
const p = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
for (const [k, v] of Object.entries(p)) { if (k.startsWith('J.')) JUMP[k.slice(2)] = v; else TUNING[k] = v; }
const out = [];
for (const [name, fn] of Object.entries(S)) { const r = await fn(true); out.push(`${name}:${r.falls ? 'FALL@' + r.firstFall : 'ok'}`); }
console.log(out.join(' '));
