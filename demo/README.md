# NOVA · Jolt physical character demo (TPS)

A browser demo of a fully physics-driven humanoid: **standing balance, walking, turning, jumping and push recovery** with no animation clips and no learned policy. Every pose comes from torque-limited Jolt joint motors ("muscles") following targets from a hand-designed balance controller.

```bash
cd demo
npm install
npm run dev        # http://localhost:5173
npm test           # headless scenarios (stand, push, walk, fast, turn, zigzag, jump)
node tools/pose-test.mjs      # every pose: falls, joint-limit overshoot
node tools/routine-test.mjs 2 # automatic routine twice on three bodies
```

Controls: `W A S D` walk relative to the camera · `Shift` fast · `Space` jump · `F` random shove · click a body part to push it · `R` respawn · `L` go limp · drag to orbit · wheel to zoom.

Poses: `1` wave · `2` arms up · `3` arms out · `4` squat · `5` bow · `6` stand on one leg · `Esc` release. `G` (or `?auto` in the URL) runs an automatic routine: stand, wave, arms up, walk, turn, stop, squat, one leg, arms out, jump, walk back, bow. Poses and the routine only change muscle targets and walking intent; balance, gravity and the joint limits decide the actual motion.

## How it works

| Piece | File | Notes |
| --- | --- | --- |
| Jolt world | `src/physics.js` | JoltPhysics.js (official WASM build), 240 Hz fixed step, contact listener for foot contact. |
| Body | `src/ragdoll.js` | 16 parts, 75 kg, 1.78 m, mass split and torque limits from the pack's `active_ragdoll.cpp`. Knees/elbows are hinges, other joints swing-twist with anatomical limits (e.g. knee 0–132°, ankle −20…35°, hip flexion 115° / extension 25°). |
| Muscles | `Ragdoll.setGains` | Jolt motors in **stiffness/damping** mode (N·m/rad). Jolt's frequency mode scales with only the two attached bodies, far too weak to carry the body. |
| Controller | `src/controller.js` | Stand: ankle/hip strategy on the centre of mass. Walk: SIMBICON-style state machine + Raibert foot placement. Jump: crouch → push-off → aimed flight legs → absorbing landing. Recovery steps when the capture point leaves the feet. Poses blend muscle targets while balance keeps running; standing on one leg shifts the weight first, then lifts. |
| Routine | `src/routine.js` | Timed high-level intents (pose, walk direction, jump) fed to the same controller as the keyboard. `?capture` lets `tools/record-routine.mjs` step time deterministically for video. |
| Mannequin | `src/mannequin.js`, `public/models/mannequin.fbx` | The supplied Mixamo-rigged mannequin (72 bones), scaled to 1.78 m. Each frame its 16 main bones copy the rotations of the physics bodies; fingers, toes and neck keep their rest pose. Muscle effort is shaded onto the skin in a shader. The physics body proportions come from this skeleton (`tools/derive-body.mjs`). |
| View | `src/main.js` | three.js, third-person camera, COM / capture-point / foot-target markers; "Show physics colliders" reveals the capsules. |

Joint limits are hard Jolt constraints, so targets can never drive a joint past them. `tools/axis-test.mjs` checks the conventions; the HUD and `npm test` report limit overshoot (≤ ~2° transient under impacts) and joint separation (≤ ~5 mm).

The constants in `TUNING` and `JUMP` were picked with `tools/tune2.mjs`, a random search that runs the test scenarios on three body variants (68/75/84 kg, different start directions). This is parameter search of a hand-written controller, not a neural network. `node tools/check-params.mjs` reruns every scenario on every variant.

## Current limits

- Fast walk is capped at 1.5 m/s; pushes are recovered up to ~70 N·s fore-aft and ~20 N·s sideways.
- Flat ground is assumed; the step and ramp in the scene are there to try, not guaranteed.
- No get-up behaviour: after a fall it goes limp and respawns after 2.5 s.
- Push recovery is the weakest part: the default body handles a 70 N·s push from the front plus an 18 N·s sideways shove, but on unseen body variants it fails in roughly half the cases.
