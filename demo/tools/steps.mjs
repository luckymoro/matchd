// Per-step gait log: node tools/steps.mjs [seconds] [speed]
import * as THREE from 'three';
import { createWorld } from '../src/physics.js';
import { Ragdoll, P } from '../src/ragdoll.js';
import { Controller } from '../src/controller.js';
const DT = 1 / 240, secs = +(process.argv[2] || 8), fast = process.argv[3] === 'fast';
const w = await createWorld(); w.addStaticBox([60, 0.5, 60], [0, -0.5, 0]);
const r = new Ragdoll(w, { position: [0, 0.03, 0] }); const c = new Controller(r); c.autoRespawn = false;
let last = c.swing, lastT = 0;
const up = (q) => new THREE.Vector3(0, 1, 0).applyQuaternion(q);
for (let k = 0; k < secs / DT; k++) {
  const t = k * DT;
  c.input.dir.set(0, 0, t > 0.5 ? 1 : 0); c.input.fast = fast;
  c.update(DT); w.step(DT);
  if (c.swing !== last || c.mode === 'fallen') {
    const s = c.state, f = (v) => v.toFixed(2);
    const st = c.swing === 1 ? P.rFoot : P.lFoot; // new stance foot = old swing foot
    const lat = c.com.clone().sub(s[c.swing === 1 ? P.rFoot : P.lFoot].pos).x;
    const hu = up(s[P.hips].rot), cu = up(s[P.chest].rot);
    console.log(`t=${f(t)} dur=${f(t - lastT)} ${c.mode} vd=${f(c.vd)} vf=${f(c.comVel.z)} vl=${f(c.comVel.x)} comX-stance=${f(lat)} stepZ=${f(s[st].pos.z - s[st === P.lFoot ? P.rFoot : P.lFoot].pos.z)} footY=${f(s[P.lFoot].pos.y)},${f(s[P.rFoot].pos.y)} hipsTilt=${f(hu.x)},${f(hu.z)} chestTilt=${f(cu.x)},${f(cu.z)}`);
    last = c.swing; lastT = t;
    if (c.mode === 'fallen') break;
  }
}
