// Robust random search over gait + jump constants using the test scenarios on
// several perturbed bodies (parameter search of the hand-written controller, no
// neural network). Usage: node tools/tune2.mjs <evals> <seed> [start.json]
import fs from 'node:fs';
import { TUNING, JUMP } from '../src/controller.js';
import { S, VARIANT } from './sim-test.mjs';

const RANGES = {
  stepTime: [0.3, 0.5], raibertK: [0, 0.35], raibertKLat: [0.05, 0.4], stepWidth: [0.06, 0.16],
  swingKnee: [0.7, 1.4], lean0: [-0.02, 0.16], leanV: [0, 0.12], placeV: [0.1, 0.6], placeD: [-0.04, 0.12],
  lift: [0.15, 0.5], stanceKnee: [0, 0.25], pushOff: [0, 0.4],
  'J.knee': [0.6, 1.1], 'J.lean': [0.2, 0.6], 'J.launchLean': [-0.15, 0.15], 'J.arm': [-1.2, -0.3],
};
export const VARIANTS = [{ yaw: 0, mass: 75 }, { yaw: 0.35, mass: 68 }, { yaw: -0.25, mass: 84 }];
const get = (k) => (k.startsWith('J.') ? JUMP[k.slice(2)] : TUNING[k]);
const set = (p) => { for (const [k, v] of Object.entries(p)) { if (k.startsWith('J.')) JUMP[k.slice(2)] = v; else TUNING[k] = v; } };
const round = (p) => Object.fromEntries(Object.entries(p).map(([k, v]) => [k, Math.round(v * 1000) / 1000]));
let seed = +(process.argv[3] || 1);
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

async function score(p, floor = -1) {
  set(p);
  let total = 0;
  const detail = {};
  for (const v of VARIANTS) {
    Object.assign(VARIANT, v);
    for (const [name, fn] of Object.entries(S)) {
      const r = await fn(true);
      let s = r.firstFall < 0 ? 1 : r.firstFall / r.seconds;
      if (name === 'walk' || name === 'fast') s *= Math.min(1, r.dist / (name === 'walk' ? 7 : 9));
      if (name === 'jump') s *= Math.min(1, Math.max(0, r.hipsPeak - 1.09) / 0.12) * 0.5 + 0.5;
      detail[name] = +((detail[name] || 0) + s / VARIANTS.length).toFixed(2);
      total += s / VARIANTS.length;
    }
    // Early out: this candidate can no longer beat the best.
    if (total + (VARIANTS.length - 1 - VARIANTS.indexOf(v)) * 7 / VARIANTS.length <= floor) break;
  }
  return { total, detail };
}

let best = round(process.argv[4] ? JSON.parse(fs.readFileSync(process.argv[4], 'utf8')) : Object.fromEntries(Object.keys(RANGES).map((k) => [k, get(k)])));
let bs = await score(best);
console.log('start', bs.total.toFixed(3), JSON.stringify(bs.detail));
const evals = +(process.argv[2] || 40);
for (let i = 0; i < evals; i++) {
  const scale = i < evals / 2 ? 0.25 : 0.1;
  const cand = { ...best };
  for (const [k, [lo, hi]] of Object.entries(RANGES)) if (rnd() < 0.35) cand[k] = Math.min(hi, Math.max(lo, cand[k] + (rnd() * 2 - 1) * scale * (hi - lo)));
  const c = round(cand);
  const s = await score(c, bs.total);
  if (s.total > bs.total) {
    best = c; bs = s;
    console.log(i, bs.total.toFixed(3), JSON.stringify(bs.detail));
    fs.writeFileSync(`/tmp/tune2-${process.argv[3] || 1}.json`, JSON.stringify(best));
  }
}
console.log('best', bs.total.toFixed(3), JSON.stringify(bs.detail));
