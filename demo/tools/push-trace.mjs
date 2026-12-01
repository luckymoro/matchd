// Trace recovery after a sideways shove: node tools/push-trace.mjs [impulse]
import { createWorld } from '../src/physics.js';
import { Ragdoll, P } from '../src/ragdoll.js';
import { Controller } from '../src/controller.js';
const DT = 1 / 240, J = +(process.argv[2] || 30);
const w = await createWorld(); w.addStaticBox([60, 0.5, 60], [0, -0.5, 0]);
const r = new Ragdoll(w, { position: [0, 0.03, 0] }); const c = new Controller(r); c.autoRespawn = false;
for (let k = 0; k < 4 / DT; k++) {
  const t = k * DT;
  if (Math.abs(t - 1) < DT / 2) r.impulse(P.chest, { x: J, y: 0, z: 0 });
  c.update(DT); w.step(DT);
  if (t > 0.95 && k % 12 === 0) {
    const s = c.state, f = (v) => v.toFixed(2);
    console.log(`t=${f(t)} ${c.mode} sw=${c.swing} ph=${f(c.t)} comX=${f(c.com.x)} vX=${f(c.comVel.x)} vZ=${f(c.comVel.z)} capX=${f(c.capture.x)} lF=${f(s[P.lFoot].pos.x)},${f(s[P.lFoot].pos.y)} rF=${f(s[P.rFoot].pos.x)},${f(s[P.rFoot].pos.y)} c=${+c.contact[1]}${+c.contact[-1]} tgtX=${f(c.footTarget.x)} up=${f(c.up)}`);
    if (c.mode === 'fallen') break;
  }
}
