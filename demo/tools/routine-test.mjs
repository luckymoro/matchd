// Runs the automatic routine headless on several bodies: node tools/routine-test.mjs [loops]
import { createWorld, buildScene } from '../src/physics.js';
import { Ragdoll } from '../src/ragdoll.js';
import { Controller } from '../src/controller.js';
import { createAuto, ROUTINE_LENGTH } from '../src/routine.js';
import { VARIANTS } from './variants.mjs';

const DT = 1 / 240, loops = +(process.argv[2] || 1);
for (const v of VARIANTS) {
  const w = await createWorld();
  buildScene(w); // same scene as the browser demo (step, ramp, boxes)
  const r = new Ragdoll(w, { position: [0, 0.03, 0], yaw: v.yaw, mass: v.mass });
  const c = new Controller(r); c.autoRespawn = false;
  const auto = createAuto(c, true);
  const falls = []; let maxOver = 0, wasFallen = false;
  for (let k = 0; k < (ROUTINE_LENGTH * loops) / DT; k++) {
    auto.run(DT); c.update(DT); w.step(DT);
    if (c.mode === 'fallen' && !wasFallen) falls.push(`${(k * DT).toFixed(1)}s (${auto.label})`);
    wasFallen = c.mode === 'fallen';
    if (c.mode === 'fallen' && c.modeT > 2.5) c.respawn();
    if (k % 8 === 0 && c.mode !== 'fallen') for (const j of r.jointReport()) maxOver = Math.max(maxOver, j.over);
  }
  console.log(JSON.stringify(v), 'falls:', falls.length ? falls.join(', ') : 'none', `limitOver=${maxOver.toFixed(2)}deg`);
}
