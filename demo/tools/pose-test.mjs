// Pose scenarios: node tools/pose-test.mjs [pose...]
// Holds each pose for a while, releases it, and reports falls, joint-limit
// overshoot, the highest hand / lowest hips reached and feet on the ground.
import { createWorld } from '../src/physics.js';
import { Ragdoll, P } from '../src/ragdoll.js';
import { Controller, POSES } from '../src/controller.js';
import { VARIANT } from './sim-test.mjs';

const DT = 1 / 240;
export async function poseRun(name, quiet = false) {
  const w = await createWorld();
  w.addStaticBox([60, 0.5, 60], [0, -0.5, 0]);
  const r = new Ragdoll(w, { position: [0, 0.03, 0], yaw: VARIANT.yaw, mass: VARIANT.mass });
  const c = new Controller(r); c.autoRespawn = false;
  let fell = -1, maxOver = 0, handY = 0, hipsMin = 9, singleT = 0;
  const secs = 9;
  for (let k = 0; k < secs / DT; k++) {
    const t = k * DT;
    c.input.pose = t > 1 && t < 7 ? name : null;
    c.update(DT); w.step(DT);
    if (process.env.TRACE && k % 24 === 0 && t > +process.env.TRACE) { const f = (v) => v.toFixed(2); const e = c.balanceErr(c.state); console.log(`t=${f(t)} ${c.mode} w=${f(c.poseW)} ef=${f(e.ef)} el=${f(e.el)} vf=${f(e.vf)} vl=${f(e.vl)} up=${f(c.up)} hipsY=${f(c.state[P.hips].pos.y)} c=${+c.contact[1]}${+c.contact[-1]} knee=${f(r.joints[P.lShin].c.GetCurrentAngle())},${f(r.joints[P.rShin].c.GetCurrentAngle())}`); }
    if (c.mode === 'fallen') { fell = +t.toFixed(2); break; }
    if (k % 8 === 0) for (const j of r.jointReport()) maxOver = Math.max(maxOver, j.over);
    if (t > 3 && t < 7) {
      handY = Math.max(handY, c.state[P.lHand].pos.y, c.state[P.rHand].pos.y);
      hipsMin = Math.min(hipsMin, c.state[P.hips].pos.y);
      if (c.contact[1] !== c.contact[-1]) singleT += DT;
    }
  }
  const res = { pose: name, fell, final: c.mode, limitOverDeg: +maxOver.toFixed(2), handY: +handY.toFixed(2), hipsMin: +hipsMin.toFixed(2), singleSupportS: +singleT.toFixed(2) };
  if (!quiet) console.log(JSON.stringify(res));
  return res;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const want = process.argv.slice(2);
  for (const name of want.length ? want : Object.keys(POSES)) await poseRun(name);
}
