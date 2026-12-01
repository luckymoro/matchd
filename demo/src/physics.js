// Jolt world setup shared by the browser demo and the headless test.
import initJolt from 'jolt-physics/wasm-compat';

export const LAYER_STATIC = 0;
export const LAYER_MOVING = 1;

export async function createWorld() {
  const Jolt = await initJolt();

  const objectFilter = new Jolt.ObjectLayerPairFilterTable(2);
  objectFilter.EnableCollision(LAYER_STATIC, LAYER_MOVING);
  objectFilter.EnableCollision(LAYER_MOVING, LAYER_MOVING);
  const bpStatic = new Jolt.BroadPhaseLayer(0);
  const bpMoving = new Jolt.BroadPhaseLayer(1);
  const bpInterface = new Jolt.BroadPhaseLayerInterfaceTable(2, 2);
  bpInterface.MapObjectToBroadPhaseLayer(LAYER_STATIC, bpStatic);
  bpInterface.MapObjectToBroadPhaseLayer(LAYER_MOVING, bpMoving);

  const settings = new Jolt.JoltSettings();
  settings.mObjectLayerPairFilter = objectFilter;
  settings.mBroadPhaseLayerInterface = bpInterface;
  settings.mObjectVsBroadPhaseLayerFilter = new Jolt.ObjectVsBroadPhaseLayerFilterTable(
    settings.mBroadPhaseLayerInterface, 2, settings.mObjectLayerPairFilter, 2);
  const jolt = new Jolt.JoltInterface(settings);
  Jolt.destroy(settings);

  const system = jolt.GetPhysicsSystem();
  const bodyInterface = system.GetBodyInterface();
  system.SetGravity(new Jolt.Vec3(0, -9.81, 0));
  const ps = system.GetPhysicsSettings();
  ps.mNumVelocitySteps = 12;
  ps.mNumPositionSteps = 4;
  system.SetPhysicsSettings(ps);

  // Contact bookkeeping: callbacks mark bodies touching something every step.
  const contactSet = new Set();
  const listener = new Jolt.ContactListenerJS();
  const mark = (b1, b2) => {
    const a = Jolt.wrapPointer(b1, Jolt.Body), b = Jolt.wrapPointer(b2, Jolt.Body);
    const ia = a.GetID().GetIndexAndSequenceNumber(), ib = b.GetID().GetIndexAndSequenceNumber();
    contactSet.add(ia + ':' + ib);
    contactSet.add(ib + ':' + ia);
  };
  listener.OnContactValidate = () => Jolt.ValidateResult_AcceptAllContactsForThisBodyPair;
  listener.OnContactAdded = (b1, b2) => mark(b1, b2);
  listener.OnContactPersisted = (b1, b2) => mark(b1, b2);
  listener.OnContactRemoved = () => {};
  system.SetContactListener(listener);

  const world = {
    Jolt, jolt, system, bodyInterface, contactSet,
    statics: [],
    dynamics: [],
    step(dt) {
      contactSet.clear();
      jolt.Step(dt, 1);
    },
    addStaticBox(halfExtents, pos, rot = [0, 0, 0, 1], friction = 0.9) {
      const shape = new Jolt.BoxShapeSettings(new Jolt.Vec3(...halfExtents), 0.02);
      const s = new Jolt.BodyCreationSettings(shape.Create().Get(), new Jolt.RVec3(...pos), new Jolt.Quat(...rot),
        Jolt.EMotionType_Static, LAYER_STATIC);
      s.mFriction = friction;
      const body = bodyInterface.CreateBody(s);
      Jolt.destroy(s);
      bodyInterface.AddBody(body.GetID(), Jolt.EActivation_DontActivate);
      const rec = { body, halfExtents, kind: 'static' };
      world.statics.push(rec);
      return rec;
    },
    addDynamicBox(halfExtents, pos, mass) {
      const shape = new Jolt.BoxShapeSettings(new Jolt.Vec3(...halfExtents), 0.02);
      const s = new Jolt.BodyCreationSettings(shape.Create().Get(), new Jolt.RVec3(...pos), new Jolt.Quat(0, 0, 0, 1),
        Jolt.EMotionType_Dynamic, LAYER_MOVING);
      s.mOverrideMassProperties = Jolt.EOverrideMassProperties_CalculateInertia;
      s.mMassPropertiesOverride.mMass = mass;
      s.mFriction = 0.7;
      const body = bodyInterface.CreateBody(s);
      Jolt.destroy(s);
      bodyInterface.AddBody(body.GetID(), Jolt.EActivation_Activate);
      const rec = { body, halfExtents, kind: 'box' };
      world.dynamics.push(rec);
      return rec;
    },
  };
  return world;
}

export function buildScene(world) {
  world.addStaticBox([60, 0.5, 60], [0, -0.5, 0]);
  // A low step and a gentle ramp to walk onto.
  world.addStaticBox([1.2, 0.04, 1.2], [4, 0.04, 6]);
  const a = 0.09; // ~10 degrees
  world.addStaticBox([1.5, 0.05, 3], [-5, 0.25, 6], [Math.sin(a / 2), 0, 0, Math.cos(a / 2)]);
  for (let i = 0; i < 4; i++) world.addDynamicBox([0.2, 0.2, 0.2], [2 + i * 0.5, 0.2, 3], 6);
}
