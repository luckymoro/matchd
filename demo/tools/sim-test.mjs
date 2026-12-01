// Headless scenarios: node tools/sim-test.mjs [scenario...]
import * as THREE from 'three';
import { createWorld } from '../src/physics.js';
import { Ragdoll, P } from '../src/ragdoll.js';
import { Controller, TUNING } from '../src/controller.js';

const DT = 1 / 240;
if (process.env.FAST) TUNING.fastSpeed = +process.env.FAST;
// VARIANT perturbs the body so tuning cannot overfit one exact trajectory.
export const VARIANT = { yaw: 0, mass: 75 };
export async function run(name, seconds, script, quiet = false) {
  const w = await createWorld();
  w.addStaticBox([60, 0.5, 60], [0, -0.5, 0]);
  const r = new Ragdoll(w, { position: [0, 0.03, 0], yaw: VARIANT.yaw, mass: VARIANT.mass });
  const c = new Controller(r);
  c.autoRespawn = false;
  let falls = 0, maxOver = 0, maxSep = 0, peak = 0, wasFallen = false, firstFall = -1;
  const modes = {};
  const start = new THREE.Vector3();
  for (let k = 0; k < seconds / DT; k++) {
    const t = k * DT;
    script(c, t, r);
    c.update(DT);
    w.step(DT);
    if (process.env.TRACE && k % 24 === 0 && t >= +process.env.TRACE) {
      const f = (v) => v.toFixed(2);
      console.log(`t=${f(t)} ${c.mode} sw=${c.swing} ph=${f(c.t)} vd=${f(c.vd)} v=(${f(c.comVel.x)},${f(c.comVel.z)}) hd=${f(c.heading)} c=${+c.contact[1]}${+c.contact[-1]} up=${f(c.up)} rec=${c.recoverSteps}`);
    }
    if (k === 240) start.copy(c.com);
    modes[c.mode] = (modes[c.mode] || 0) + DT;
    if (c.mode === 'fallen' && !wasFallen) { falls++; if (firstFall < 0) firstFall = t; if (quiet) break; }
    wasFallen = c.mode === 'fallen';
    if (k % 8 === 0) {
      for (const j of r.jointReport()) maxOver = Math.max(maxOver, j.over);
      maxSep = Math.max(maxSep, r.maxSeparation(c.state));
    }
    if (t > 1) peak = Math.max(peak, c.state[P.hips].pos.y);
  }
  const d = c.com.clone().sub(start); d.y = 0;
  const res = { name, seconds, falls, firstFall: +firstFall.toFixed(2), dist: +d.length().toFixed(2), speed: +(d.length() / (seconds - 1)).toFixed(2), hipsPeak: +peak.toFixed(2), limitOverDeg: +maxOver.toFixed(2), sepMm: +(maxSep * 1000).toFixed(1), final: c.mode, modes: Object.fromEntries(Object.entries(modes).map(([k, v]) => [k, +v.toFixed(1)])) };
  if (!quiet) console.log(JSON.stringify(res));
  return res;
}

const want = process.argv.slice(2);
export const S = {
  stand: (q) => run('stand', 10, () => {}, q),
  push: (q) => run('push', 10, (c, t, r) => {
    if (Math.abs(t - 3) < DT / 2) r.impulse(P.chest, { x: 0, y: 0, z: 70 });
    if (Math.abs(t - 6) < DT / 2) r.impulse(P.chest, { x: +(process.env.PUSH_LAT || 18), y: 0, z: 0 });
  }, q),
  walk: (q) => run('walk', 14, (c, t) => { c.input.dir.set(0, 0, t > 1 && t < 12 ? 1 : 0); }, q),
  fast: (q) => run('fast', 14, (c, t) => { c.input.dir.set(0, 0, t > 1 && t < 12 ? 1 : 0); c.input.fast = true; }, q),
  turn: (q) => run('turn', 16, (c, t) => { const a = t > 1 ? (t - 1) * 0.5 : 0; c.input.dir.set(Math.sin(a), 0, Math.cos(a)); }, q),
  zigzag: (q) => run('zigzag', 12, (c, t) => { const d = t < 1 ? [0, 0, 0] : t < 4 ? [0, 0, 1] : t < 5.5 ? [-0.707, 0, 0.707] : t < 7 ? [0, 0, 0] : t < 9 ? [0.707, 0, -0.707] : [0, 0, 0]; c.input.dir.set(...d); if (Math.abs(t - 10.5) < DT / 2) c.input.jump = true; }, q),
  jump: (q) => run('jump', 10, (c, t) => { if ([1.5, 4.5, 7.5].some((x) => Math.abs(t - x) < DT / 2)) c.input.jump = true; }, q),
};
if (import.meta.url === `file://${process.argv[1]}`) for (const k of want.length ? want : Object.keys(S)) await S[k]();
