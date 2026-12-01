// Trace a scenario: node tools/trace.mjs [seconds] [scenario]
import { createWorld } from '../src/physics.js';
import { Ragdoll, P } from '../src/ragdoll.js';
import { Controller } from '../src/controller.js';

const DT = 1 / 240;
const secs = +(process.argv[2] || 3);
const scen = process.argv[3] || 'stand';
const w = await createWorld();
w.addStaticBox([60, 0.5, 60], [0, -0.5, 0]);
const r = new Ragdoll(w, { position: [0, 0.03, 0] });
const c = new Controller(r);
c.autoRespawn = false;
for (let k = 0; k < secs / DT; k++) {
  const t = k * DT;
  if (scen === 'walk') c.input.dir.set(0, 0, t > 0.5 ? 1 : 0);
  if (scen === 'jump' && Math.abs(t - 1) < DT / 2) c.input.jump = true;
  c.update(DT);
  w.step(DT);
  if (k % 12 === 0) {
    const s = c.state;
    const e = c.balanceErr(s);
    const f = (v) => v.toFixed(2);
    const eff = r.effort(DT);
    console.log(`t=${f(t)} ${c.mode.padEnd(6)} sw=${c.swing} com=(${f(c.com.x)},${f(c.com.y)},${f(c.com.z)}) ef=${f(e.ef)} el=${f(e.el)} vf=${f(e.vf)} vl=${f(e.vl)} up=${f(c.up)} cL=${+c.contact[1]} cR=${+c.contact[-1]} hipsY=${f(s[P.hips].pos.y)} knee=${f(r.joints[P.lShin].c.GetCurrentAngle())},${f(r.joints[P.rShin].c.GetCurrentAngle())} eff[hipL,kneeL,ankL]=${f(eff[P.lThigh])},${f(eff[P.lShin])},${f(eff[P.lFoot])} spine=${f(eff[P.spine])}`);
  }
}
