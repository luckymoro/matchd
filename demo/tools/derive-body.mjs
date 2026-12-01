// Derive physics joint positions from the mannequin skeleton (scaled to 1.78 m).
import fs from 'node:fs';
const B = JSON.parse(fs.readFileSync(process.argv[2] || '/tmp/bones.json', 'utf8'));
const s = 1.78 / B.HeadTop_End[1];
const sub = (a, b) => a.map((v, i) => v - b[i]);
const len = (v) => Math.hypot(...v);
const f = (v) => +v.toFixed(3);
const Lt = len(sub(B.LeftUpLeg, B.LeftLeg)) * s, Ls = len(sub(B.LeftLeg, B.LeftFoot)) * s, ha = B.LeftFoot[1] * s;
const legX = B.LeftUpLeg[0] * s, legZ = B.LeftUpLeg[2] * s;
const thighY = ha + Ls + Lt;
const hipsY = thighY + (B.Hips[1] - B.LeftUpLeg[1]) * s;
const rel = (n) => sub(B[n], B.Hips).map((v) => v * s);
const out = {
  scale: f(s), Lt: f(Lt), Ls: f(Ls), ankleH: f(ha), legX: f(legX), legZ: f(legZ),
  hips: [0, f(hipsY), f(B.Hips[2] * s)],
  spine: [0, f(hipsY + rel('Spine1')[1]), f(rel('Spine1')[2])],
  chest: [0, f(hipsY + rel('Spine2')[1]), f(rel('Spine2')[2])],
  head: [0, f(hipsY + rel('Neck')[1]), f(rel('Neck')[2])],
  headTop: f(hipsY + rel('HeadTop_End')[1]),
  shoulder: [f(rel('LeftArm')[0]), f(hipsY + rel('LeftArm')[1]), f(rel('LeftArm')[2])],
  upperArm: f(len(sub(B.LeftArm, B.LeftForeArm)) * s), foreArm: f(len(sub(B.LeftForeArm, B.LeftHand)) * s),
  hand: f(len(sub(B.LeftHand, B.LeftHandMiddle4)) * s),
  ankleZ: f(B.LeftFoot[2] * s), toeEndZ: f(B.LeftToe_End[2] * s),
};
console.log(JSON.stringify(out));
