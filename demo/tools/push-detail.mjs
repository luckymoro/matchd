// Detailed push-recovery trace: node tools/push-detail.mjs [from] [to]
import * as THREE from 'three';
import { createWorld } from '../src/physics.js';
import { Ragdoll, P } from '../src/ragdoll.js';
import { Controller } from '../src/controller.js';
const DT = 1 / 240, from = +(process.argv[2] || 4.6), to = +(process.argv[3] || 5.4);
const w = await createWorld(); w.addStaticBox([60, 0.5, 60], [0, -0.5, 0]);
const r = new Ragdoll(w, { position: [0, 0.03, 0] }); const c = new Controller(r); c.autoRespawn = false;
const f = (v) => v.toFixed(2);
for (let k = 0; k < to / DT; k++) {
  const t = k * DT;
  if (Math.abs(t - 3) < DT / 2) r.impulse(P.chest, { x: 0, y: 0, z: 70 });
  c.update(DT); w.step(DT);
  if (t >= from && k % 6 === 0) {
    const s = c.state;
    const fy = (i) => new THREE.Vector3(0, 0, 1).applyQuaternion(s[i].rot).y;
    console.log(`t=${f(t)} ${c.mode} sw=${c.swing} ph=${f(c.t)} v=${f(c.comVel.z)} comZ=${f(c.com.z)} lF=${f(s[P.lFoot].pos.x)},${f(s[P.lFoot].pos.y)},${f(s[P.lFoot].pos.z)} rF=${f(s[P.rFoot].pos.x)},${f(s[P.rFoot].pos.y)},${f(s[P.rFoot].pos.z)} toeY=${f(fy(P.lFoot))},${f(fy(P.rFoot))} knee=${f(r.joints[P.lShin].c.GetCurrentAngle())},${f(r.joints[P.rShin].c.GetCurrentAngle())} c=${+c.contact[1]}${+c.contact[-1]} up=${f(c.up)}`);
  }
}
