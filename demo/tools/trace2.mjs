// Posture trace: node tools/trace2.mjs [seconds] [walk|stand]
import * as THREE from 'three';
import { createWorld } from '../src/physics.js';
import { Ragdoll, P, fromJoltCS } from "../src/ragdoll.js";
import { Controller, TUNING } from '../src/controller.js';
const DT = 1 / 240, secs = +(process.argv[2] || 2), scen = process.argv[3] || 'walk';
const w = await createWorld(); w.addStaticBox([60, 0.5, 60], [0, -0.5, 0]);
const r = new Ragdoll(w, { position: [0, 0.03, 0] }); const c = new Controller(r); c.autoRespawn = false;
const up = (q) => new THREE.Vector3(0, 1, 0).applyQuaternion(q);
for (let k = 0; k < secs / DT; k++) {
  const t = k * DT;
  if (scen === 'walk') c.input.dir.set(0, 0, t > 0.5 ? 1 : 0);
  c.update(DT); w.step(DT);
  if (k % 12 === 0 && t > 0.5) {
    const s = c.state, e = r.effort(DT), f = (v) => v.toFixed(2);
    const hu = up(s[P.hips].rot), cu = up(s[P.chest].rot);
    const lf = s[P.lFoot].pos, rf = s[P.rFoot].pos;
    const st = c.swing === 1 ? P.rThigh : P.lThigh, jj = r.joints[st];
    const cs = jj.c.GetRotationInConstraintSpace();
    const cq = fromJoltCS(cs);
    const errDeg = jj.target ? (cq.angleTo(jj.target) * 180 / Math.PI).toFixed(1) : '-';
    const relNow = s[P.hips].rot.clone().invert().multiply(s[st].rot);
    const csFromRel = jj.offInv.clone().multiply(relNow);
    const tl = 'csFromRel=' + csFromRel.toArray().map((v) => v.toFixed(2)).join(',');
    const cl = cq.toArray().map((v) => v.toFixed(2)).join(',');
    console.log(`t=${f(t)} ${c.mode.slice(0, 4)} sw=${c.swing} ph=${f(c.t / TUNING.stepTime)} hipsUp=${f(hu.x)},${f(hu.z)} chestUp=${f(cu.x)},${f(cu.z)} lF=${f(lf.x)},${f(lf.y)},${f(lf.z)} rF=${f(rf.x)},${f(rf.y)} c=${+c.contact[1]}${+c.contact[-1]} effHip=${f(e[P.lThigh])},${f(e[P.rThigh])} stHipErr=${errDeg} tgt=${tl} cur=${cl}`);
  }
}
