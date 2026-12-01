import * as THREE from 'three';
import { createWorld } from '../src/physics.js';
import { Ragdoll, P } from '../src/ragdoll.js';
const w = await createWorld();
w.system.SetGravity(new w.Jolt.Vec3(0,0,0));
const r = new Ragdoll(w, { position: [0, 2, 0] });
const X=new THREE.Vector3(1,0,0),Y=new THREE.Vector3(0,1,0),Z=new THREE.Vector3(0,0,1);
const q=(ax,a)=>new THREE.Quaternion().setFromAxisAngle(ax,a);
for (const i of r.joints.keys()) if (r.joints[i]) r.setGains(i, 8, 1);
r.setRelTarget(P.lThigh, q(X,-0.8));            // flex 46 deg
r.setRelTarget(P.rThigh, q(Y,1.2));             // yaw 69 -> limit 30
r.setRelTarget(P.lUpperArm, q(Z,1.4));          // abduct 80 (range -10..90)
r.setRelTarget(P.rUpperArm, q(Z,1.4));          // right arm inward 80 -> limit 10
r.setHinge(P.lShin, 1.0); r.setHinge(P.lLowerArm, 1.0);
r.setRelTarget(P.lFoot, q(X,1.2));               // plantar 69 -> limit 35
const st=[];
for (let k=0;k<480;k++) w.step(1/240);
r.readState(st);
for (const j of r.jointReport()) console.log(j.name.padEnd(10), j.angles.map(a=>a.toFixed(1)).join(' / '), 'over', j.over.toFixed(2));
console.log('lKnee z-hips z', (st[P.lShin].pos.z-st[P.hips].pos.z).toFixed(3), 'lHand x', (st[P.lHand].pos.x-st[P.hips].pos.x).toFixed(2), 'lLowerArm hand z', (st[P.lHand].pos.z - st[P.lLowerArm].pos.z).toFixed(3), 'lfoot toe y', st[P.lFoot].rot.clone() && new THREE.Vector3(0,0,1).applyQuaternion(st[P.lFoot].rot).y.toFixed(2));
console.log('sep', r.maxSeparation(st).toFixed(4));
