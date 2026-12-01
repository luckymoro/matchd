// Physics-based locomotion controller: no animation clips. Every joint gets a
// target orientation that its torque-limited Jolt motor ("muscle") tries to reach;
// balance comes from feedback on the centre of mass (COM).
//  - Stand: ankle/hip strategy driving the COM over the feet, upright pelvis via stance hips.
//  - Walk: SIMBICON-style finite-state gait with Raibert foot placement.
//  - Jump: crouch -> explosive extension -> flight -> absorbing landing.
//  - Push recovery: if the capture point leaves the feet, take recovery steps.
import * as THREE from 'three';
import { P, ANKLE_H, LEG_LEN } from './ragdoll.js';

const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
const G = 9.81;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (t) => t * t * (3 - 2 * t);

const qa = (axis, a) => new THREE.Quaternion().setFromAxisAngle(axis, a);
const LEG = {
  1: { thigh: P.lThigh, shin: P.lShin, foot: P.lFoot, arm: P.lUpperArm, fore: P.lLowerArm, hand: P.lHand },
  [-1]: { thigh: P.rThigh, shin: P.rShin, foot: P.rFoot, arm: P.rUpperArm, fore: P.rLowerArm, hand: P.rHand },
};

// Physical poses: muscle targets only (see poseOpts). arms: side -> [shoulderPitch, shoulderRoll, elbow].
// Shoulder range is pitch -120..50 deg, roll -10..90 deg; elbow 0..135 deg.
export const POSES = {
  wave: { label: 'Wave', arms: { [-1]: (t) => [-1.95, 0.35, 0.75 + 0.45 * Math.sin(t * 4 * Math.PI)] } },
  armsUp: { label: 'Arms up', arms: { 1: [-2.0, 0.15, 0.1], [-1]: [-2.0, 0.15, 0.1] } },
  armsOut: { label: 'Arms out', arms: { 1: [0, 1.45, 0.05], [-1]: [0, 1.45, 0.05] } },
  squat: { label: 'Squat', knee: 1.1, lean: 0.85, rate: 0.6, shinCap: 0.18, arms: { 1: [-2.0, 0.1, 0.15], [-1]: [-2.0, 0.1, 0.15] } },
  bow: { label: 'Bow', lean: 0.55, knee: 0.15 },
  oneLeg: { label: 'One leg', lift: 1, rate: 0.7, arms: { 1: [0, 0.75, 0.25], [-1]: [0, 0.75, 0.25] } },
};

export const JUMP = { knee: 0.6, lean: 0.302, launchLean: -0.028, arm: -0.372 };

export const TUNING = {
  stepTime: 0.307,
  walkSpeed: 1.2,
  fastSpeed: 1.5,
  raibertK: 0.138,
  raibertKLat: 0.161,
  stepWidth: 0.16,
  swingKnee: 1.126,
  ankleKp: 2.2,
  ankleKd: 0.6,
  lean0: 0.16,
  leanV: 0.011,
  placeV: 0.453,
  placeD: 0.047,
  lift: 0.464,
  stanceKnee: 0.224,
  pushOff: 0.082,
  cpK: 0.89,
};

export class Controller {
  constructor(ragdoll) {
    this.r = ragdoll;
    this.state = [];
    this.mode = 'stand';
    this.heading = ragdoll.spawnYaw || 0;
    this.vd = 0;
    this.t = 0;
    this.modeT = 0;
    this.swing = 1;
    this.input = { dir: new THREE.Vector3(), fast: false, jump: false, pose: null };
    this.poseW = 0;
    this.activePose = null;
    this.poseT = 0;
    this.metrics = {};
    this.com = new THREE.Vector3();
    this.comVel = new THREE.Vector3();
    this.capture = new THREE.Vector3();
    this.footTarget = new THREE.Vector3();
    this.recoverSteps = 0;
    this.fallenT = 0;
    this.time = 0;
  }

  get Qh() { return qa(Y, this.heading); }
  get fwd() { return new THREE.Vector3(Math.sin(this.heading), 0, Math.cos(this.heading)); }
  get left() { return new THREE.Vector3(Math.cos(this.heading), 0, -Math.sin(this.heading)); }

  orient(pitch, roll = 0, yawOff = 0) {
    return qa(Y, this.heading + yawOff).multiply(qa(X, pitch)).multiply(qa(Z, roll));
  }

  // Relative joint target from desired world orientations.
  rel(parentRot, childRot) { return parentRot.clone().invert().multiply(childRot); }

  measure() {
    const s = this.r.readState(this.state);
    const M = this.r.totalMass;
    this.com.set(0, 0, 0); this.comVel.set(0, 0, 0);
    let m = 0;
    s.forEach((b, i) => {
      const mi = this.r.world.bodyInterface ? this.partMass(i) : 1;
      this.com.addScaledVector(b.com, mi); this.comVel.addScaledVector(b.vel, mi); m += mi;
    });
    this.com.divideScalar(m); this.comVel.divideScalar(m);
    const groundY = Math.min(s[P.lFoot].pos.y, s[P.rFoot].pos.y) - ANKLE_H;
    const h = Math.max(0.3, this.com.y - groundY);
    const w0 = Math.sqrt(G / h);
    this.capture.copy(this.com).addScaledVector(this.comVel, 1 / w0);
    this.capture.y = groundY;
    this.contact = { 1: this.r.touching(P.lFoot), [-1]: this.r.touching(P.rFoot) };
    this.up = new THREE.Vector3(0, 1, 0).applyQuaternion(s[P.chest].rot).y;
    void M;
    return s;
  }

  partMass(i) { return this._masses ? this._masses[i] : (this._masses = this.r.bodies.map((b) => 1 / b.GetMotionProperties().GetInverseMass()))[i]; }

  setMode(m) { this.mode = m; this.modeT = 0; }

  update(dt) {
    this.time += dt;
    this.modeT += dt;
    const s = this.measure();
    const inp = this.input;

    // Heading follows input direction with a turn-rate limit.
    const mag = Math.min(1, inp.dir.length());
    let turnErr = 0;
    if (mag > 0.1 && this.mode !== 'fallen') {
      const want = Math.atan2(inp.dir.x, inp.dir.z);
      let d = want - this.heading;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      turnErr = Math.abs(d);
      // A planted foot only allows ~38 deg of twist (hip 30 + ankle 8) per step, so turn slower at speed.
      const rate = Math.max(0.8, 2.0 - this.vd);
      this.heading += clamp(d, -rate * dt, rate * dt);
    }
    // Slow down for sharp turns, then speed up once facing the new direction.
    const turnScale = clamp(Math.cos(turnErr), 0.2, 1);
    const target = mag > 0.1 ? (inp.fast ? TUNING.fastSpeed : TUNING.walkSpeed) * mag * turnScale : 0;
    this.vd += clamp(target - this.vd, -1.2 * dt, 0.9 * dt);

    // Keep a jump press pending for 3 s (e.g. pressed while still stepping to a stop).
    if (inp.jump) { this.jumpAge = (this.jumpAge || 0) + dt; if (this.jumpAge > 3) inp.jump = false; } else this.jumpAge = 0;

    const airborne = this.mode === "flight";
    if (this.mode !== 'fallen' && (this.up < (airborne ? -0.2 : 0.35) || this.com.y - Math.min(s[P.lFoot].pos.y, s[P.rFoot].pos.y) < 0.45)) {
      this.setMode('fallen');
    }

    switch (this.mode) {
      case 'stand': this.stand(dt, s, this.poseOpts(dt)); break;
      case 'walk': this.walk(dt, s); break;
      case 'crouch': case 'launch': case 'flight': case 'land': this.jump(dt, s); break;
      case 'fallen': this.fallen(dt, s); break;
    }
  }

  // --- shared pieces -------------------------------------------------------
  // arms (optional): per side [shoulderPitch, shoulderRoll, elbow]; pitch < 0 raises
  // the arm forward, roll > 0 raises it sideways. Joint limits still clamp in Jolt.
  upperBody(s, lean, armSwing = 0, armOut = 0.12, elbow = 0.3, arms = null) {
    const r = this.r;
    r.setGains(P.spine, 14); r.setGains(P.chest, 14); r.setGains(P.head, 8);
    // Spine/chest keep the trunk at the requested world lean on top of the pelvis.
    const chestDes = this.orient(lean * 1.3);
    r.setRelTarget(P.spine, this.rel(s[P.hips].rot, this.orient(lean * 1.15)));
    r.setRelTarget(P.chest, this.rel(s[P.spine].rot, chestDes));
    r.setRelTarget(P.head, this.rel(s[P.chest].rot, this.orient(0)));
    for (const side of [1, -1]) {
      const L = LEG[side];
      r.setGains(L.arm, arms ? 9 : 6); r.setGains(L.fore, 6); r.setGains(L.hand, 4);
      if (arms) {
        const [pitch, roll, elb] = arms[side];
        r.setRelTarget(L.arm, qa(X, pitch).multiply(qa(Z, roll * side)));
        r.setHinge(L.fore, elb);
      } else {
        r.setRelTarget(L.arm, qa(X, armSwing * side).multiply(qa(Z, armOut * side)));
        r.setHinge(L.fore, elbow + Math.max(0, -armSwing * side) * 0.6);
      }
      r.setRelTarget(L.hand, new THREE.Quaternion());
    }
  }

  // Double-support leg: the whole posture is specified in world space (pelvis,
  // thigh, shin), so the hips also lock the legs-pelvis parallelogram sideways.
  // The ankle tilts the shin to pitch/roll, which moves the COM over the feet.
  stanceLeg(s, side, pelvisDes, knee, shinPitch, shinRoll, f = { hip: 18, knee: 16, ankle: 10 }, toe = 0, shinCap = 0.28) {
    const r = this.r, L = LEG[side];
    r.setGains(L.thigh, f.hip); r.setGains(L.shin, f.knee); r.setGains(L.foot, f.ankle);
    // Shin lean is capped by ankle dorsiflexion (20 deg); the thigh takes the rest of the knee bend.
    const shinLean = Math.min(knee * 0.5, shinCap);
    const shinDes = this.orient(shinPitch + shinLean, shinRoll);
    const thighDes = this.orient(shinPitch + shinLean - knee, shinRoll);
    r.setRelTarget(L.thigh, this.rel(pelvisDes, thighDes));
    r.setHinge(L.shin, knee);
    r.setRelTarget(L.foot, this.rel(shinDes, s[L.foot].rot).multiply(qa(X, toe)));
  }

  balanceErr(s, shift = 0, stanceSide = -1) {
    const c = s[P.lFoot].pos.clone().add(s[P.rFoot].pos).multiplyScalar(0.5);
    if (shift > 0) c.lerp(s[LEG[stanceSide].foot].pos, shift);
    c.addScaledVector(this.fwd, 0.06);
    const e = this.com.clone().sub(c);
    return { ef: e.dot(this.fwd), el: e.dot(this.left), vf: this.comVel.dot(this.fwd), vl: this.comVel.dot(this.left), center: c };
  }

  // Blend toward the requested pose (this.input.pose). Poses only change muscle
  // targets; balance, gravity and joint limits still decide what the body does.
  poseOpts(dt) {
    const want = POSES[this.input.pose] ? this.input.pose : null;
    if (this.poseW <= 0) { this.activePose = want; this.poseT = 0; }
    const target = want && want === this.activePose ? 1 : 0;
    const p = POSES[this.activePose];
    const rate = (p && p.rate) || 1.5;
    this.poseW = clamp(this.poseW + clamp(target - this.poseW, -rate * dt, rate * dt), 0, 1);
    this.poseT += dt;
    if (!p || this.poseW <= 0) return {};
    const w = smooth(this.poseW);
    const def = [0, 0.12, 0.3];
    const armOf = (side) => {
      const a = p.arms && p.arms[side];
      const v = typeof a === 'function' ? a(this.poseT) : a || def;
      return def.map((d, i) => lerp(d, v[i], w));
    };
    const o = { knee: lerp(0.12, p.knee ?? 0.12, w), lean: lerp(0.03, p.lean ?? 0.03, w), arms: { 1: armOf(1), [-1]: armOf(-1) } };
    if (o.knee > 0.5) { o.kp = 3; o.kd = 1.5; }
    if (p.shinCap) o.shinCap = p.shinCap;
    if (p.lift) {
      o.liftSide = p.lift;
      o.shift = clamp(this.poseW / 0.5, 0, 1);
      // Lift only once the weight is over the stance foot.
      o.lift = smooth(clamp((this.poseW - 0.55) / 0.45, 0, 1));
    }
    return o;
  }

  // --- modes ---------------------------------------------------------------
  stand(dt, s, opts = {}) {
    const ls = opts.liftSide || 0, sts = -ls;
    const { ef, el, vf, vl, center } = this.balanceErr(s, opts.shift || 0, sts || -1);
    const knee = opts.knee ?? 0.12;
    const pitch = clamp(-((opts.kp ?? TUNING.ankleKp) * ef + (opts.kd ?? TUNING.ankleKd) * vf), -0.3, 0.3);
    const single = opts.lift > 0.02;
    // Weight still shifted onto one foot (lifting or lowering): keep the stronger lateral balance.
    const loaded = single || (opts.shift || 0) > 0.3;
    const roll = loaded ? clamp(3.5 * el + 1.2 * vl, -0.26, 0.26) : clamp(TUNING.ankleKp * el + TUNING.ankleKd * vl, -0.2, 0.2);
    const pelvisDes = this.orient(opts.lean ?? 0.03);
    const gains = opts.gains || { hip: 18, knee: 16, ankle: 10 };
    for (const side of [1, -1]) {
      if (side === ls && opts.lift > 0.02) {
        // Raised leg: thigh forward, knee bent, foot level. The knee stays bent until the
        // thigh is half down, so the foot comes down under the body instead of kicking forward.
        const L = LEG[side], r = this.r;
        r.setGains(L.thigh, 14); r.setGains(L.shin, 12); r.setGains(L.foot, 8);
        r.setRelTarget(L.thigh, qa(X, -1.25 * opts.lift));
        r.setHinge(L.shin, 1.5 * Math.min(1, opts.lift * 2));
        r.setRelTarget(L.foot, this.rel(s[L.shin].rot, this.orient(0))); // keep the sole level for landing
      } else {
        this.stanceLeg(s, side, pelvisDes, knee, pitch, roll, side === sts && loaded ? { hip: 22, knee: 18, ankle: 20 } : gains, opts.toe || 0, opts.shinCap ?? 0.28);
      }
    }
    this.upperBody(s, opts.lean ?? 0.03, opts.armSwing ?? 0, opts.armOut ?? 0.12, opts.elbow ?? 0.3, opts.arms || null);
    if (opts.noTransitions) return;

    // Push recovery / start walking / turn in place.
    // Judge recovery against the real support: both feet, or the stance foot on one leg
    // (not the shifting balance target, which would read a weight shift as a fall).
    const support = single ? s[LEG[sts].foot].pos.clone().addScaledVector(this.fwd, 0.06) : this.balanceErr(s).center;
    const cp = this.capture.clone().sub(support);
    const cpf = cp.dot(this.fwd), cpl = cp.dot(this.left);
    const footYaw = new THREE.Vector3(0, 0, 1).applyQuaternion(s[P.hips].rot);
    let yawErr = this.heading - Math.atan2(footYaw.x, footYaw.z);
    yawErr = Math.atan2(Math.sin(yawErr), Math.cos(yawErr));
    const outside = cpf > 0.16 || cpf < -0.1 || Math.abs(cpl) > (single ? 0.1 : 0.17);
    if (this.vd > 0.05 || outside || Math.abs(yawErr) > 0.35) {
      this.recoverSteps = outside && this.vd <= 0.05 ? 3 : 0;
      // Step with the leg on the side the body is falling towards, else the unloaded one.
      const unloaded = this.contact[1] !== this.contact[-1] ? (this.contact[1] ? -1 : 1) : 0;
      this.swing = unloaded || (Math.abs(cpl) > 0.08 ? Math.sign(cpl) : (s[P.lFoot].pos.clone().sub(this.capture).dot(this.fwd) < s[P.rFoot].pos.clone().sub(this.capture).dot(this.fwd) ? 1 : -1));
      this.beginStep(s);
      this.setMode('walk');
      return;
    }
    const settled = this.modeT > 0.3 && Math.hypot(this.comVel.x, this.comVel.z) < 0.15;
    if (this.input.jump && settled && this.poseW <= 0 && this.contact[1] && this.contact[-1]) { this.input.jump = false; this.setMode('crouch'); }
  }

  beginStep(s) {
    this.t = 0;
    this.swingStart = new THREE.Quaternion().copy(s[LEG[this.swing].thigh].rot);
    this.kneeStart = null;
  }

  walk(dt, s) {
    const T = TUNING.stepTime;
    this.t += dt;
    const sw = this.swing, st = -sw;
    const Ls = LEG[sw], Lt = LEG[st];
    const fwd = this.fwd, left = this.left;
    const phase = clamp(this.t / T, 0, 1);

    // Contacts contradict the plan (planned stance foot bounced off, swing foot still
    // loaded): swap roles instead of flinging the unloaded leg with the stance hip.
    if (phase < 0.5 && this.contact[sw] && !this.contact[st]) {
      this.swapT = (this.swapT || 0) + dt;
      if (this.swapT > 0.03) {
        this.swapT = 0; this.swing = st; this.beginStep(s);
        // The (bent) former swing knee eases straight instead of kicking the foot forward.
        this.kneeStart = this.r.joints[LEG[sw].shin].c.GetCurrentAngle();
        return;
      }
    } else this.swapT = 0;

    // Torso: lean forward with speed; stance hip enforces it.
    const lean = TUNING.lean0 + TUNING.leanV * this.vd;
    const pelvisDes = this.orient(lean * 0.6);

    // Raibert foot placement relative to the COM, expressed as a swing-thigh angle.
    const vf = this.comVel.dot(fwd), vl = this.comVel.dot(left);
    let placeF = vf * T * TUNING.placeV + TUNING.raibertK * (vf - this.vd) + TUNING.placeD;
    // Stopping or moving backward: step to the capture point so momentum comes to rest there.
    const cpF = TUNING.cpK * vf / Math.sqrt(G / Math.max(0.6, this.com.y - this.capture.y));
    placeF = lerp(placeF, cpF, clamp(1 - this.vd / 0.4, 0, 1));
    if (vf < 0) placeF = Math.min(placeF, cpF);
    // When falling toward the stance side, let the swing foot come in under the body.
    const width = vl * sw < -0.15 ? 0.3 : 1;
    let placeL = vl * T * TUNING.placeV + TUNING.raibertKLat * vl + sw * TUNING.stepWidth * width;
    // Never place the swing foot closer than 10 cm (sideways) to the stance foot: no stepping on it.
    const stanceRelL = s[Lt.foot].pos.clone().sub(this.com).dot(left);
    placeL = sw > 0 ? Math.max(placeL, stanceRelL + 0.10) : Math.min(placeL, stanceRelL - 0.10);
    const hip = s[Ls.thigh].pos;
    const comRel = this.com.clone().sub(hip);
    const df = comRel.dot(fwd) + placeF, dl = comRel.dot(left) + placeL;
    const Lleg = LEG_LEN;
    const thighPitch = -Math.asin(clamp(df / Lleg, -0.7, 0.7));
    const thighRoll = Math.asin(clamp(dl / Lleg, -0.35, 0.35));
    this.footTarget.copy(this.com).addScaledVector(fwd, placeF).addScaledVector(left, placeL);
    this.footTarget.y = this.capture.y;

    // Swing leg: lift (knee flexed) early, reach and extend late.
    const knee = phase < 0.45 ? TUNING.swingKnee : lerp(TUNING.swingKnee, 0.08, smooth(clamp((phase - 0.45) / 0.35, 0, 1)));
    const lift = phase < 0.45 ? -TUNING.lift * Math.sin(Math.PI * phase / 0.45) : 0;
    const thighDes = this.orient(thighPitch + lift - knee * 0.25, thighRoll);
    const blend = smooth(clamp(phase / 0.3, 0, 1));
    const thighCmd = this.swingStart.clone().slerp(thighDes, blend);
    const r = this.r;
    r.setGains(Ls.thigh, 14); r.setGains(Ls.shin, 14); r.setGains(Ls.foot, 10);
    r.setRelTarget(Ls.thigh, this.rel(s[P.hips].rot, thighCmd));
    r.setHinge(Ls.shin, knee);
    r.setRelTarget(Ls.foot, this.rel(s[Ls.shin].rot, this.orient(phase < 0.6 ? -0.15 : -0.05)));

    // Stance leg: hip holds pelvis, ankle mildly corrects, push off late in stance.
    const stanceKnee = TUNING.stanceKnee;
    const pushOff = phase > 0.6 ? TUNING.pushOff * this.vd * smooth((phase - 0.6) / 0.4) : 0;
    const L = LEG[st];
    r.setGains(L.thigh, 20); r.setGains(L.shin, 18); r.setGains(L.foot, 5);
    // A stance hip can only level the pelvis through a loaded foot; when that foot is
    // off the ground, bring the leg back under the body instead of flinging it.
    if (this.contact[st] || phase > 0.5) r.setRelTarget(L.thigh, this.rel(pelvisDes, s[L.thigh].rot));
    else r.setRelTarget(L.thigh, this.rel(s[P.hips].rot, this.orient(-0.05)));
    r.setHinge(L.shin, lerp(Math.max(stanceKnee, this.kneeStart ?? stanceKnee), stanceKnee, smooth(clamp(phase / 0.4, 0, 1))));
    const footDes = this.orient(pushOff);
    r.setRelTarget(L.foot, this.rel(s[L.shin].rot, footDes));

    // Arms swing opposite to the legs.
    const swingAmt = (0.15 + 0.25 * this.vd) * Math.cos(Math.PI * phase);
    this.upperBody(s, lean, -swingAmt * st * 1, 0.12, 0.35);
    void Lt;

    // Step switch on swing-foot touchdown (or timeout).
    // Switch legs only once the swing foot has landed (unless the stance foot also left the ground).
    if ((phase > 0.7 && this.contact[sw]) || (this.t > T * 1.5 && !this.contact[st]) || this.t > T * 2.5) {
      if (this.recoverSteps > 0) this.recoverSteps--;
      this.swing = st;
      this.beginStep(s);
      const slow = Math.abs(vf) < 0.25 && Math.abs(vl) < 0.25;
      const footYaw = new THREE.Vector3(0, 0, 1).applyQuaternion(s[P.hips].rot);
      let yawErr = this.heading - Math.atan2(footYaw.x, footYaw.z);
      yawErr = Math.atan2(Math.sin(yawErr), Math.cos(yawErr));
      if (this.vd < 0.05 && slow && this.recoverSteps === 0 && Math.abs(yawErr) < 0.2) this.setMode('stand');
    }
    // A jump request stays pending (see update) and fires once standing.
  }

  jump(dt, s) {
    const r = this.r;
    const { ef, vf } = this.balanceErr(s);
    if (this.mode === 'crouch') {
      const k = smooth(clamp(this.modeT / 0.55, 0, 1));
      this.stand(dt, s, { knee: JUMP.knee * k, lean: JUMP.lean * k, armSwing: 0.7 * k, elbow: 0.2, kp: 3, kd: 1.5, noTransitions: true });
      if (this.modeT > 0.7) this.setMode("launch");
    } else if (this.mode === 'launch') {
      // Maximum-effort extension; height comes only from motor torque limits.
      // The posture stays COM-over-feet so the push is vertical; toes push last.
      const toe = smooth(clamp((this.modeT - 0.08) / 0.12, 0, 1)) * 0.6;
      this.stand(dt, s, { knee: 0, lean: JUMP.launchLean, armSwing: JUMP.arm, elbow: 0.2, kp: 3, kd: 1.5, toe, noTransitions: true, gains: { hip: 26, knee: 28, ankle: 24 } });
      for (const side of [1, -1]) { r.setGains(LEG[side].arm, 10); }
      if ((!this.contact[1] && !this.contact[-1] && this.modeT > 0.05) || this.modeT > 0.35) this.setMode('flight');
    } else if (this.mode === 'flight') {
      // Aim both feet under the predicted landing COM (world-space leg targets).
      const tuck = smooth(clamp(this.modeT / 0.15, 0, 1));
      const knee = 0.4 * tuck;
      const fwd = this.fwd, left = this.left;
      for (const side of [1, -1]) {
        const L = LEG[side];
        r.setGains(L.thigh, 11); r.setGains(L.shin, 12); r.setGains(L.foot, 10);
        const rel = this.com.clone().sub(s[L.thigh].pos);
        const df = rel.dot(fwd) + this.comVel.dot(fwd) * 0.12;
        const dl = this.comVel.dot(left) * 0.12; // under the hip sideways
        const thighDes = this.orient(-Math.asin(clamp(df / (LEG_LEN * 0.93), -0.6, 0.6)) - knee * 0.6, Math.asin(clamp(dl / (LEG_LEN * 0.93), -0.3, 0.3)));
        r.setRelTarget(L.thigh, this.rel(s[P.hips].rot, thighDes));
        r.setHinge(L.shin, knee);
        r.setRelTarget(L.foot, this.rel(s[L.shin].rot, this.orient(0)));
      }
      this.upperBody(s, 0.08, -0.4, 0.3, 0.3);
      if ((this.contact[1] || this.contact[-1]) && this.modeT > 0.08) this.setMode('land');
      if (this.modeT > 1.5) this.setMode('land');
    } else if (this.mode === 'land') {
      // Absorb: soft knees first, then stiffen back to standing.
      const k = smooth(clamp(this.modeT / 0.5, 0, 1));
      this.stand(dt, s, {
        knee: lerp(0.75, 0.12, k), lean: lerp(0.3, 0.03, k), armSwing: lerp(-0.4, 0, k), armOut: 0.25,
        gains: { hip: lerp(10, 18, k), knee: lerp(8, 16, k), ankle: lerp(6, 10, k) }, noTransitions: this.modeT < 0.35,
      });
      if (this.mode === 'land' && this.modeT > 0.6) this.setMode('stand');
    }
  }

  fallen(dt, s) {
    // Mostly limp but with muscle tone, like a person who lost balance.
    const r = this.r;
    if (this.modeT < dt * 1.5) r.setStrength(0.25);
    for (const j of r.joints) {
      if (!j) continue;
      r.setGains(j.part, 4);
      if (j.type === 'hinge') r.setHinge(j.part, 0.3); else r.setRelTarget(j.part, new THREE.Quaternion());
    }
    if (this.modeT > 2.5 && this.autoRespawn !== false) this.respawn();
  }

  respawn(pos) {
    const p = pos || [this.state[P.hips].pos.x, 0.03, this.state[P.hips].pos.z];
    this.r.teleport(p, this.heading);
    this.r.setStrength(1);
    this.vd = 0;
    this.setMode('stand');
  }
}
