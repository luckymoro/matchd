// Small grid over the jump shape; reports jump height and whether it stays up.
import { createWorld } from '../src/physics.js';
import { Ragdoll, P } from '../src/ragdoll.js';
import { Controller, JUMP } from '../src/controller.js';
const DT = 1 / 240;
for (const knee of [0.8, 0.95, 1.1]) for (const lean of [0.4, 0.55]) for (const launchLean of [-0.2, -0.1, 0]) for (const arm of [-0.6, -1.1]) {
  Object.assign(JUMP, { knee, lean, launchLean, arm });
  const w = await createWorld(); w.addStaticBox([60, 0.5, 60], [0, -0.5, 0]);
  const r = new Ragdoll(w, { position: [0, 0.03, 0] }); const c = new Controller(r); c.autoRespawn = false;
  let peak = 0, fell = false, minUp = 1;
  for (let k = 0; k < 6 / DT; k++) {
    const t = k * DT;
    if (Math.abs(t - 1) < DT / 2 || Math.abs(t - 3.5) < DT / 2) c.input.jump = true;
    c.update(DT); w.step(DT);
    if (t > 1) peak = Math.max(peak, c.state[P.hips].pos.y);
    if (c.mode === 'flight') minUp = Math.min(minUp, c.up);
    if (c.mode === 'fallen') { fell = true; break; }
  }
  console.log(JSON.stringify({ knee, lean, launchLean, arm, rise: +(peak - 0.96).toFixed(2), minUpFlight: +minUp.toFixed(2), fell }));
}
