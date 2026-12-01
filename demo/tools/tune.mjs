// Random-search the hand-designed controller's constants in simulation (no neural
// network, no learned policy). Usage: node tools/tune.mjs <evals> <seed> [start.json]
import fs from 'node:fs';
import { createWorld } from '../src/physics.js';
import { Ragdoll, P } from '../src/ragdoll.js';
import { Controller, TUNING } from '../src/controller.js';

const DT = 1 / 240;
const RANGES = {
  stepTime: [0.3, 0.55], raibertK: [0.0, 0.4], raibertKLat: [0.0, 0.4], stepWidth: [0.04, 0.14],
  swingKnee: [0.6, 1.3], lean0: [-0.05, 0.12], leanV: [0, 0.15], placeV: [0.2, 0.7], placeD: [-0.08, 0.08],
  lift: [0.1, 0.5], stanceKnee: [0.0, 0.25], pushOff: [0, 0.5],
};

let seed = +(process.argv[3] || 1);
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

async function episode(params, scen) {
  Object.assign(TUNING, params);
  const w = await createWorld();
  w.addStaticBox([80, 0.5, 80], [0, -0.5, 0]);
  const r = new Ragdoll(w, { position: [0, 0.03, 0] });
  const c = new Controller(r); c.autoRespawn = false;
  const secs = 12;
  let speedErr = 0, n = 0;
  for (let k = 0; k < secs / DT; k++) {
    const t = k * DT;
    if (scen === 'walk') c.input.dir.set(0, 0, 1);
    if (scen === 'fast') { c.input.dir.set(0, 0, 1); c.input.fast = true; }
    if (scen === 'turn') { const a = t * 0.6; c.input.dir.set(Math.sin(a), 0, Math.cos(a)); }
    if (scen === 'stopgo') c.input.dir.set(0, 0, (t % 6) < 3.5 ? 1 : 0);
    c.update(DT); w.step(DT);
    if (c.mode === 'fallen') return { alive: t, speedErr: 9 };
    if (t > 4 && scen !== 'stopgo') { speedErr += Math.abs(c.comVel.length() - c.vd); n++; }
  }
  return { alive: secs, speedErr: n ? speedErr / n : 0 };
}

async function score(params) {
  let s = 0;
  for (const scen of ['walk', 'fast', 'turn', 'stopgo']) {
    const e = await episode(params, scen);
    s += e.alive - Math.min(3, e.speedErr * 3);
  }
  return s;
}

const base = process.argv[4] ? JSON.parse(fs.readFileSync(process.argv[4], 'utf8')) : Object.fromEntries(Object.keys(RANGES).map((k) => [k, TUNING[k]]));
let best = { ...base }, bestS = await score(best);
console.log('start', bestS.toFixed(2));
const evals = +(process.argv[2] || 60);
for (let i = 0; i < evals; i++) {
  const scale = i < evals / 3 ? 0.5 : 0.2;
  const cand = { ...best };
  for (const [k, [lo, hi]] of Object.entries(RANGES)) {
    if (rnd() < 0.5) cand[k] = Math.min(hi, Math.max(lo, cand[k] + (rnd() * 2 - 1) * scale * (hi - lo)));
  }
  const s = await score(cand);
  if (s > bestS) { best = cand; bestS = s; console.log(i, bestS.toFixed(2), JSON.stringify(Object.fromEntries(Object.entries(best).map(([k, v]) => [k, +v.toFixed(3)])))); }
}
fs.writeFileSync(`/tmp/tune-${process.argv[3] || 1}.json`, JSON.stringify(best));
console.log('best', bestS.toFixed(2));
