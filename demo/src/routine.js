// Automatic routine: high-level intents only (walk direction, pose, jump). The
// controller and physics produce the motion exactly as they do for the keyboard.
// The path stays on open ground (the step, ramp and boxes are at +Z).
export const ROUTINE = [
  { at: 0, label: 'Standing balance' },
  { at: 2.5, pose: 'wave', label: 'Waving' },
  { at: 6, pose: 'armsUp', label: 'Arms up' },
  { at: 9.5, dir: [0, 0, -1], label: 'Walking' },
  { at: 14, dir: [-1, 0, 0], label: 'Turning while walking' },
  { at: 18.5, label: 'Stopping' },
  { at: 21, pose: 'squat', label: 'Squat' },
  { at: 25.5, pose: 'oneLeg', label: 'Standing on one leg' },
  { at: 31.5, pose: 'armsOut', label: 'Arms out' },
  { at: 34.5, label: 'Getting ready to jump' },
  { at: 36, jump: true, label: 'Jump' },
  { at: 39, dir: [0.7, 0, 0.7], label: 'Walking back' },
  { at: 43.5, label: 'Stopping' },
  { at: 46, pose: 'bow', label: 'Bow' },
  { at: 50, label: 'Standing balance' },
  { at: 52, end: true },
];
export const ROUTINE_LENGTH = 52;

export function createAuto(ctrl, on = false) {
  const auto = {
    on, t: 0, idx: -1, label: '',
    toggle(v = !auto.on) { Object.assign(auto, { on: v, t: 0, idx: -1, label: '' }); ctrl.input.pose = null; },
    run(dt) {
      auto.t += dt;
      while (auto.idx + 1 < ROUTINE.length && ROUTINE[auto.idx + 1].at <= auto.t) {
        const s = ROUTINE[++auto.idx];
        if (s.end) { auto.t = 0; auto.idx = -1; continue; }
        auto.label = s.label;
        ctrl.input.pose = s.pose || null;
        ctrl.input.dir.set(...(s.dir || [0, 0, 0]));
        ctrl.input.fast = !!s.fast;
        if (s.jump) ctrl.input.jump = true;
      }
    },
  };
  return auto;
}
