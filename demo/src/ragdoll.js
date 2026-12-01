// 16-part humanoid built on Jolt bodies + constraints, shaped after the mannequin. Mass split
// and torque limits follow the NOVA pack's active_ragdoll.cpp (1.78 m, 75 kg).
// Every body has identity rotation in the rest pose (standing, arms down,
// facing +Z, character-left = +X), so a joint's relative rotation is identity at rest.
import * as THREE from 'three';
import { LAYER_MOVING } from './physics.js';

const D = Math.PI / 180;

export const P = {
  hips: 0, spine: 1, chest: 2, head: 3,
  lUpperArm: 4, lLowerArm: 5, lHand: 6, rUpperArm: 7, rLowerArm: 8, rHand: 9,
  lThigh: 10, lShin: 11, lFoot: 12, rThigh: 13, rShin: 14, rFoot: 15,
};

// origin = joint to parent (world, rest). shape: capsule from a to b (relative
// to origin) with radius r, or box with half extents h at offset c.
// Joint positions and segment lengths come from the mannequin rig
// (public/models/mannequin.fbx scaled to 1.78 m, see tools/derive-body.mjs); legs
// are straightened and arms lowered to 10 deg from vertical for the physics rest pose.
export const ANKLE_H = 0.123;
export const LEG_LEN = 0.916;
const AX = 0.1736, AY = -0.9848; // arm rest direction (10 deg out from vertical)
const arm = (side, a, b) => [[side * AX * a, AY * a, 0], [side * AX * b, AY * b, 0]];
export const PARTS = [
  { name: 'hips', parent: -1, origin: [0, 1.088, 0], mass: 0.22, shape: { cap: [[-0.06, 0.03, 0], [0.06, 0.03, 0]], r: 0.1 } },
  { name: 'spine', parent: P.hips, origin: [0, 1.275, -0.039], mass: 0.16, shape: { cap: [[-0.06, 0.05, 0.01], [0.06, 0.05, 0.01]], r: 0.1 } },
  { name: 'chest', parent: P.spine, origin: [0, 1.39, -0.055], mass: 0.18, shape: { cap: [[-0.08, 0.07, 0], [0.08, 0.07, 0]], r: 0.11 } },
  { name: 'head', parent: P.chest, origin: [0, 1.52, -0.074], mass: 0.07, shape: { cap: [[0, 0.1, 0.06], [0, 0.17, 0.06]], r: 0.09 } },
  { name: 'lUpperArm', parent: P.chest, origin: [0.167, 1.446, -0.072], mass: 0.022, shape: { cap: arm(1, 0.03, 0.22), r: 0.045 } },
  { name: 'lLowerArm', parent: P.lUpperArm, origin: [0.211, 1.195, -0.072], mass: 0.013, shape: { cap: arm(1, 0.03, 0.24), r: 0.038 } },
  { name: 'lHand', parent: P.lLowerArm, origin: [0.259, 0.922, -0.072], mass: 0.005, shape: { cap: arm(1, 0.03, 0.15), r: 0.035 } },
  { name: 'rUpperArm', parent: P.chest, origin: [-0.167, 1.446, -0.072], mass: 0.022, shape: { cap: arm(-1, 0.03, 0.22), r: 0.045 } },
  { name: 'rLowerArm', parent: P.rUpperArm, origin: [-0.211, 1.195, -0.072], mass: 0.013, shape: { cap: arm(-1, 0.03, 0.24), r: 0.038 } },
  { name: 'rHand', parent: P.rLowerArm, origin: [-0.259, 0.922, -0.072], mass: 0.005, shape: { cap: arm(-1, 0.03, 0.15), r: 0.035 } },
  { name: 'lThigh', parent: P.hips, origin: [0.101, 1.039, 0], mass: 0.095, shape: { cap: [[0, -0.07, 0], [0, -0.4, 0]], r: 0.07 } },
  { name: 'lShin', parent: P.lThigh, origin: [0.101, 0.571, 0], mass: 0.035, shape: { cap: [[0, -0.05, 0], [0, -0.39, 0]], r: 0.05 } },
  { name: 'lFoot', parent: P.lShin, origin: [0.101, 0.123, 0], mass: 0.015, shape: { box: [0.06, 0.035, 0.14], c: [0, -0.088, 0.07] } },
  { name: 'rThigh', parent: P.hips, origin: [-0.101, 1.039, 0], mass: 0.095, shape: { cap: [[0, -0.07, 0], [0, -0.4, 0]], r: 0.07 } },
  { name: 'rShin', parent: P.rThigh, origin: [-0.101, 0.571, 0], mass: 0.035, shape: { cap: [[0, -0.05, 0], [0, -0.39, 0]], r: 0.05 } },
  { name: 'rFoot', parent: P.rShin, origin: [-0.101, 0.123, 0], mass: 0.015, shape: { box: [0.06, 0.035, 0.14], c: [0, -0.088, 0.07] } },
];

// Swing-twist joints use the twist axis = +X (pitch), so the asymmetric
// anatomical range sits on the twist min/max. Positive pitch rotates +Y toward +Z:
// forward bend for the trunk, backward swing for a limb hanging down.
// yaw = rotation about Y, roll = about Z (outward for the left side).
// rollOffset shifts the roll range centre (mirrored for the right side).
export const JOINTS = {
  spine: { type: 'st', pitch: [-12, 25], yaw: 12, roll: 14, torque: 300, kp: 1000, kd: 80 },
  chest: { type: 'st', pitch: [-10, 20], yaw: 15, roll: 12, torque: 260, kp: 800, kd: 60 },
  head: { type: 'st', pitch: [-30, 40], yaw: 32, roll: 24, torque: 85, kp: 150, kd: 15 },
  upperArm: { type: 'st', pitch: [-120, 50], yaw: 35, roll: 50, rollOffset: 40, torque: 120, kp: 150, kd: 14 },
  lowerArm: { type: 'hinge', axis: -1, range: [0, 135], torque: 75, kp: 60, kd: 6 },
  hand: { type: 'st', pitch: [-30, 30], yaw: 15, roll: 18, torque: 30, kp: 15, kd: 1.5 },
  thigh: { type: 'st', pitch: [-115, 25], yaw: 30, roll: 30, rollOffset: 5, torque: 280, kp: 1000, kd: 90 },
  shin: { type: 'hinge', axis: 1, range: [0, 132], torque: 190, kp: 700, kd: 55 },
  foot: { type: 'st', pitch: [-20, 35], yaw: 8, roll: 15, torque: 90, kp: 450, kd: 35 },
};

export function jointDefFor(name) {
  const k = name.replace(/^[lr]/, '');
  return JOINTS[k.charAt(0).toLowerCase() + k.slice(1)];
}

const _q = new THREE.Quaternion();

// Jolt's swing-twist constraint space is our joint frame (X twist, Y yaw, Z roll)
// rotated 90 deg about X: Jolt Y = -our Z, Jolt Z = our Y (measured in tools/trace2.mjs).
export function toJoltCS(q, out) {
  out.Set(q.x, -q.z, q.y, q.w);
  return out;
}
export function fromJoltCS(r) {
  return new THREE.Quaternion(r.GetX(), r.GetZ(), -r.GetY(), r.GetW());
}

export class Ragdoll {
  constructor(world, { mass = 75, position = [0, 0, 0], yaw = 0 } = {}) {
    this.world = world;
    this.totalMass = mass;
    this.bodies = [];
    this.ids = [];
    this.joints = []; // index by child part
    this.strength = 1;
    this._build(position, yaw);
  }

  _build(position, yaw) {
    const { Jolt, bodyInterface, system } = this.world;
    const filter = new Jolt.GroupFilterTable(PARTS.length);
    const off = new THREE.Vector3(...position);
    const yawQ = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
    this.spawnYaw = yaw;

    PARTS.forEach((p, i) => {
      let shapeSettings;
      if (p.shape.cap) {
        const a = new THREE.Vector3(...p.shape.cap[0]), b = new THREE.Vector3(...p.shape.cap[1]);
        const mid = a.clone().add(b).multiplyScalar(0.5);
        const dir = b.clone().sub(a);
        const half = Math.max(0.01, dir.length() / 2);
        _q.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
        shapeSettings = new Jolt.RotatedTranslatedShapeSettings(new Jolt.Vec3(mid.x, mid.y, mid.z),
          new Jolt.Quat(_q.x, _q.y, _q.z, _q.w), new Jolt.CapsuleShapeSettings(half, p.shape.r));
        p.render = { kind: 'capsule', mid: mid.toArray(), q: _q.toArray(), half, r: p.shape.r };
      } else {
        const h = p.shape.box, c = p.shape.c;
        shapeSettings = new Jolt.RotatedTranslatedShapeSettings(new Jolt.Vec3(...c), new Jolt.Quat(0, 0, 0, 1),
          new Jolt.BoxShapeSettings(new Jolt.Vec3(...h), 0.012));
        p.render = { kind: 'box', mid: c, half: h };
      }
      const o = new THREE.Vector3(...p.origin).applyQuaternion(yawQ).add(off);
      const bcs = new Jolt.BodyCreationSettings(shapeSettings.Create().Get(), new Jolt.RVec3(o.x, o.y, o.z),
        new Jolt.Quat(yawQ.x, yawQ.y, yawQ.z, yawQ.w), Jolt.EMotionType_Dynamic, LAYER_MOVING);
      bcs.mOverrideMassProperties = Jolt.EOverrideMassProperties_CalculateInertia;
      bcs.mMassPropertiesOverride.mMass = this.totalMass * p.mass;
      bcs.mFriction = p.name.endsWith('Foot') ? 1.0 : 0.5;
      bcs.mRestitution = 0;
      bcs.mLinearDamping = 0.05;
      bcs.mAngularDamping = 0.3;
      bcs.mAllowSleeping = false;
      bcs.mCollisionGroup = new Jolt.CollisionGroup(filter, 1, i);
      const body = bodyInterface.CreateBody(bcs);
      Jolt.destroy(bcs);
      bodyInterface.AddBody(body.GetID(), Jolt.EActivation_Activate);
      this.bodies.push(body);
      this.ids.push(body.GetID().GetIndexAndSequenceNumber());
    });

    // Self-collision: off for parent/child and torso neighbours, legs keep colliding.
    const off2 = (a, b) => filter.DisableCollision(a, b);
    PARTS.forEach((p, i) => { if (p.parent >= 0) off2(i, p.parent); });
    [[P.hips, P.chest], [P.spine, P.head], [P.spine, P.lUpperArm], [P.spine, P.rUpperArm],
      [P.chest, P.lThigh], [P.chest, P.rThigh], [P.spine, P.lThigh], [P.spine, P.rThigh],
      [P.head, P.lUpperArm], [P.head, P.rUpperArm]].forEach(([a, b]) => off2(a, b));

    PARTS.forEach((p, i) => {
      if (p.parent < 0) return;
      const def = jointDefFor(p.name);
      const side = p.name.startsWith('r') ? -1 : 1;
      const parent = this.bodies[p.parent], child = this.bodies[i];
      const anchor = new THREE.Vector3(...p.origin).applyQuaternion(yawQ).add(off);
      let c, rec;
      if (def.type === 'hinge') {
        const s = new Jolt.HingeConstraintSettings();
        s.mSpace = Jolt.EConstraintSpace_WorldSpace;
        s.mPoint1 = s.mPoint2 = new Jolt.RVec3(anchor.x, anchor.y, anchor.z);
        const ax = new THREE.Vector3(def.axis, 0, 0).applyQuaternion(yawQ);
        const nm = new THREE.Vector3(0, 0, 1).applyQuaternion(yawQ);
        s.mHingeAxis1 = s.mHingeAxis2 = new Jolt.Vec3(ax.x, ax.y, ax.z);
        s.mNormalAxis1 = s.mNormalAxis2 = new Jolt.Vec3(nm.x, nm.y, nm.z);
        s.mLimitsMin = def.range[0] * D;
        s.mLimitsMax = def.range[1] * D;
        s.mMaxFrictionTorque = 1;
        c = Jolt.castObject(s.Create(parent, child), Jolt.HingeConstraint);
        Jolt.destroy(s);
        c.SetMotorState(Jolt.EMotorState_Position);
        rec = { type: 'hinge', c, def, side };
      } else {
        const s = new Jolt.SwingTwistConstraintSettings();
        s.mSpace = Jolt.EConstraintSpace_WorldSpace;
        s.mPosition1 = s.mPosition2 = new Jolt.RVec3(anchor.x, anchor.y, anchor.z);
        // Parent frame may be rolled so the roll range is centred anatomically.
        const ro = (def.rollOffset || 0) * D * side;
        const offQ = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), ro);
        const f1 = yawQ.clone().multiply(offQ);
        const tw1 = new THREE.Vector3(1, 0, 0).applyQuaternion(f1), pl1 = new THREE.Vector3(0, 1, 0).applyQuaternion(f1);
        const tw2 = new THREE.Vector3(1, 0, 0).applyQuaternion(yawQ), pl2 = new THREE.Vector3(0, 1, 0).applyQuaternion(yawQ);
        s.mTwistAxis1 = new Jolt.Vec3(tw1.x, tw1.y, tw1.z);
        s.mPlaneAxis1 = new Jolt.Vec3(pl1.x, pl1.y, pl1.z);
        s.mTwistAxis2 = new Jolt.Vec3(tw2.x, tw2.y, tw2.z);
        s.mPlaneAxis2 = new Jolt.Vec3(pl2.x, pl2.y, pl2.z);
        s.mSwingType = Jolt.ESwingType_Pyramid;
        // Jolt CS (see toJoltCS): normal cone limits yaw (about Y), plane cone limits roll (about Z).
        s.mNormalHalfConeAngle = def.yaw * D;
        s.mPlaneHalfConeAngle = def.roll * D;
        s.mTwistMinAngle = def.pitch[0] * D;
        s.mTwistMaxAngle = def.pitch[1] * D;
        s.mMaxFrictionTorque = 1;
        c = Jolt.castObject(s.Create(parent, child), Jolt.SwingTwistConstraint);
        Jolt.destroy(s);
        c.SetSwingMotorState(Jolt.EMotorState_Position);
        c.SetTwistMotorState(Jolt.EMotorState_Position);
        rec = { type: 'st', c, def, side, offInv: offQ.clone().invert() };
      }
      system.AddConstraint(c);
      rec.part = i;
      rec.parent = p.parent;
      rec.freq = 0;
      this.joints[i] = rec;
      this.setGains(i, 10, 1);
    });
    this.applyStrength();
  }

  // Muscle gain level g (12 = nominal). Absolute stiffness is used because Jolt's
  // frequency mode scales with the two attached bodies only, which is far too weak
  // to carry the whole body through a foot or knee.
  setGains(i, g, damping = 1) {
    const j = this.joints[i];
    if (!j || (j.freq === g && j.damp === damping)) return;
    j.freq = g; j.damp = damping;
    const s = g / 12;
    const kp = j.def.kp * s * s, kd = j.def.kd * s * damping;
    const { Jolt } = this.world;
    const set = (ms) => {
      const sp = ms.mSpringSettings;
      sp.mMode = Jolt.ESpringMode_StiffnessAndDamping; sp.mStiffness = kp; sp.mDamping = kd;
    };
    if (j.type === 'hinge') set(j.c.GetMotorSettings());
    else { set(j.c.GetSwingMotorSettings()); set(j.c.GetTwistMotorSettings()); }
  }

  applyStrength() {
    for (const j of this.joints) {
      if (!j) continue;
      const t = j.def.torque * this.strength;
      const lim = (ms, v) => { ms.mMinTorqueLimit = -v; ms.mMaxTorqueLimit = v; };
      if (j.type === "hinge") lim(j.c.GetMotorSettings(), t);
      // Twist here is the pitch (flexion) axis, so it gets the full torque.
      else { lim(j.c.GetSwingMotorSettings(), t); lim(j.c.GetTwistMotorSettings(), t); }
    }
  }

  setStrength(s) { this.strength = s; this.applyStrength(); }

  // Relative target for a swing-twist joint: rotation of child in parent's body frame.
  setRelTarget(i, rel) {
    const j = this.joints[i];
    const q = j.offInv.clone().multiply(rel);
    const { Jolt } = this.world;
    const jq = toJoltCS(q, new Jolt.Quat(0, 0, 0, 1));
    j.c.SetTargetOrientationCS(jq);
    Jolt.destroy(jq);
    j.target = q;
  }

  setHinge(i, angle) {
    const j = this.joints[i];
    const lo = j.def.range[0] * D, hi = j.def.range[1] * D;
    j.c.SetTargetAngle(Math.min(hi, Math.max(lo, angle)));
  }

  // Read state into plain three.js objects once per step.
  readState(state) {
    for (let i = 0; i < this.bodies.length; i++) {
      const b = this.bodies[i];
      const s = state[i] || (state[i] = { pos: new THREE.Vector3(), rot: new THREE.Quaternion(), com: new THREE.Vector3(), vel: new THREE.Vector3(), angVel: new THREE.Vector3() });
      const p = b.GetPosition(); s.pos.set(p.GetX(), p.GetY(), p.GetZ());
      const r = b.GetRotation(); s.rot.set(r.GetX(), r.GetY(), r.GetZ(), r.GetW());
      const c = b.GetCenterOfMassPosition(); s.com.set(c.GetX(), c.GetY(), c.GetZ());
      const v = b.GetLinearVelocity(); s.vel.set(v.GetX(), v.GetY(), v.GetZ());
      const w = b.GetAngularVelocity(); s.angVel.set(w.GetX(), w.GetY(), w.GetZ());
    }
    return state;
  }

  touching(i) {
    const id = this.ids[i];
    for (const k of this.world.contactSet) {
      const [a, b] = k.split(':');
      if (+a === id && !this.ids.includes(+b)) return true;
    }
    return false;
  }

  // Fraction of each joint's torque limit used in the last step (muscle effort).
  effort(dt) {
    return this.joints.map((j) => {
      if (!j) return 0;
      const lim = j.def.torque * this.strength + 1e-6;
      if (j.type === 'hinge') return Math.abs(j.c.GetTotalLambdaMotor()) / dt / lim;
      const l = j.c.GetTotalLambdaMotor();
      return Math.hypot(l.GetX(), l.GetY(), l.GetZ()) / dt / lim;
    });
  }

  // Current joint angles in degrees, compared against the configured limits.
  jointReport() {
    const out = [];
    for (const j of this.joints) {
      if (!j) continue;
      const name = PARTS[j.part].name;
      if (j.type === 'hinge') {
        const a = j.c.GetCurrentAngle() / D;
        const over = Math.max(0, j.def.range[0] - a, a - j.def.range[1]);
        out.push({ name, angles: [a], over });
      } else {
        const q = fromJoltCS(j.c.GetRotationInConstraintSpace());
        // twist about X; swing = q * twist^-1
        const tw = new THREE.Quaternion(q.x, 0, 0, q.w).normalize();
        const sw = q.clone().multiply(tw.clone().invert());
        let twist = 2 * Math.atan2(tw.x, tw.w) / D;
        if (twist > 180) twist -= 360; if (twist < -180) twist += 360;
        const yaw = 2 * Math.asin(Math.max(-1, Math.min(1, sw.y))) / D;
        const roll = 2 * Math.asin(Math.max(-1, Math.min(1, sw.z))) / D;
        const d = j.def;
        const over = Math.max(0, d.pitch[0] - twist, twist - d.pitch[1], Math.abs(yaw) - d.yaw, Math.abs(roll) - d.roll);
        out.push({ name, angles: [twist, yaw, roll], over });
      }
    }
    return out;
  }

  maxSeparation(state) {
    let m = 0;
    for (const j of this.joints) {
      if (!j) continue;
      const pa = state[j.parent], ch = state[j.part];
      // child origin is the joint; parent-local joint offset from rest data
      const rel = new THREE.Vector3(...PARTS[j.part].origin).sub(new THREE.Vector3(...PARTS[j.parent].origin));
      const wp = rel.applyQuaternion(pa.rot).add(pa.pos);
      m = Math.max(m, wp.distanceTo(ch.pos));
    }
    return m;
  }

  teleport(position, yaw) {
    const { Jolt, bodyInterface } = this.world;
    const yawQ = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
    const off = new THREE.Vector3(...position);
    PARTS.forEach((p, i) => {
      const o = new THREE.Vector3(...p.origin).applyQuaternion(yawQ).add(off);
      const id = this.bodies[i].GetID();
      bodyInterface.SetPositionAndRotation(id, new Jolt.RVec3(o.x, o.y, o.z), new Jolt.Quat(yawQ.x, yawQ.y, yawQ.z, yawQ.w), Jolt.EActivation_Activate);
      bodyInterface.SetLinearAndAngularVelocity(id, new Jolt.Vec3(0, 0, 0), new Jolt.Vec3(0, 0, 0));
    });
  }

  impulse(i, v) {
    const { Jolt, bodyInterface } = this.world;
    bodyInterface.AddImpulse(this.bodies[i].GetID(), new Jolt.Vec3(v.x, v.y, v.z));
  }
}
