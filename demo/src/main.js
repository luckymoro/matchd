import * as THREE from 'three';
import { createWorld, buildScene } from './physics.js';
import { Ragdoll, PARTS, P } from './ragdoll.js';
import { Controller, POSES } from './controller.js';
import { loadMannequin } from './mannequin.js';
import { createAuto } from './routine.js';

const DT = 1 / 240;
const MAX_SUBSTEPS = 16;

const world = await createWorld();
buildScene(world);
const ragdoll = new Ragdoll(world, { position: [0, 0.03, 0] });
const ctrl = new Controller(ragdoll);

// --- renderer / scene ------------------------------------------------------
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
document.getElementById('app').appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x9cc3e6);
scene.fog = new THREE.Fog(0x9cc3e6, 25, 70);
const camera = new THREE.PerspectiveCamera(55, innerWidth / innerHeight, 0.05, 200);

scene.add(new THREE.HemisphereLight(0xdfefff, 0x4a4136, 1.1));
const sun = new THREE.DirectionalLight(0xffffff, 2.2);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8, near: 0.5, far: 40 });
scene.add(sun, sun.target);

// Ground with a procedural grid texture.
const gridTex = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#5d6b59'; g.fillRect(0, 0, 256, 256);
  g.fillStyle = '#56644f'; g.fillRect(0, 0, 128, 128); g.fillRect(128, 128, 128, 128);
  g.strokeStyle = 'rgba(255,255,255,0.18)'; g.lineWidth = 2; g.strokeRect(0, 0, 256, 256);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(60, 60);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
})();

const meshFor = (rec, color) => {
  const [hx, hy, hz] = rec.halfExtents;
  const mat = hx > 20 ? new THREE.MeshStandardMaterial({ map: gridTex, roughness: 0.95 }) : new THREE.MeshStandardMaterial({ color, roughness: 0.7 });
  const m = new THREE.Mesh(new THREE.BoxGeometry(hx * 2, hy * 2, hz * 2), mat);
  m.castShadow = hx < 20; m.receiveShadow = true;
  scene.add(m);
  return m;
};
const syncBody = (mesh, body) => {
  const p = body.GetPosition(), q = body.GetRotation();
  mesh.position.set(p.GetX(), p.GetY(), p.GetZ());
  mesh.quaternion.set(q.GetX(), q.GetY(), q.GetZ(), q.GetW());
};
for (const s of world.statics) { s.mesh = meshFor(s, 0x8b949e); syncBody(s.mesh, s.body); }
for (const d of world.dynamics) d.mesh = meshFor(d, 0xc9853d);

// Character: one mesh per physics part (capsule/box exactly matching the collider).
const skin = new THREE.Color(0xd9dde3), joint = new THREE.Color(0x3a86ff);
const partMeshes = PARTS.map((p, i) => {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: skin.clone(), roughness: 0.55, metalness: 0.05 });
  let m;
  if (p.render.kind === 'capsule') {
    m = new THREE.Mesh(new THREE.CapsuleGeometry(p.render.r, p.render.half * 2, 6, 14), mat);
    m.position.fromArray(p.render.mid);
    m.quaternion.fromArray(p.render.q);
  } else {
    const [hx, hy, hz] = p.render.half;
    m = new THREE.Mesh(new THREE.BoxGeometry(hx * 2, hy * 2, hz * 2), mat);
    m.position.fromArray(p.render.mid);
  }
  m.castShadow = true; m.receiveShadow = true;
  m.userData.part = i;
  g.add(m);
  if (p.parent >= 0) {
    const j = new THREE.Mesh(new THREE.SphereGeometry(0.03, 12, 8), new THREE.MeshStandardMaterial({ color: joint, roughness: 0.4 }));
    g.add(j);
  }
  if (p.name === 'head') { // face direction marker
    const v = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.035, 0.03), new THREE.MeshStandardMaterial({ color: 0x1f2937 }));
    v.position.set(0, 0.15, 0.09); g.add(v);
  }
  scene.add(g);
  return { group: g, mesh: m, mat };
});
const pickables = partMeshes.map((p) => p.mesh);

// The mannequin mesh, driven bone-by-bone from the physics bodies.
let mannequin = null;
try {
  mannequin = await loadMannequin('/models/mannequin.fbx');
  scene.add(mannequin.object);
} catch (err) {
  console.error('Mannequin failed to load, showing colliders instead', err);
  document.getElementById('colliders').checked = true;
}

document.getElementById('loading').remove();

// Balance markers.
const mk = (color, r) => { const m = new THREE.Mesh(new THREE.RingGeometry(r * 0.6, r, 24), new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, depthTest: false, transparent: true, opacity: 0.9 })); m.rotation.x = -Math.PI / 2; m.renderOrder = 10; scene.add(m); return m; };
const comMarker = mk(0x7ee787, 0.05), capMarker = mk(0xff7b72, 0.07), footMarker = mk(0xd2a8ff, 0.06);
const comLine = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]), new THREE.LineBasicMaterial({ color: 0x7ee787 }));
scene.add(comLine);
const pushArrow = new THREE.ArrowHelper(new THREE.Vector3(1, 0, 0), new THREE.Vector3(), 0.6, 0xff4d4d, 0.15, 0.08);
pushArrow.visible = false; scene.add(pushArrow);
let pushArrowT = 0;

// --- input -----------------------------------------------------------------
const keys = new Set();
addEventListener('keydown', (e) => {
  keys.add(e.code);
  if (e.code === 'Space') { ctrl.input.jump = true; e.preventDefault(); }
  if (e.code === 'KeyR') ctrl.respawn();
  if (e.code === 'KeyF') randomShove();
  if (e.code === 'KeyL') { ctrl.setMode('fallen'); }
  if (e.code === 'KeyG') toggleAuto();
  const digit = /^Digit(\d)$/.exec(e.code);
  if (digit) {
    if (auto.on) toggleAuto(false);
    const name = POSE_KEYS[+digit[1] - 1];
    ctrl.input.pose = name && ctrl.input.pose !== name ? name : null;
  }
  if (e.code === 'Escape') ctrl.input.pose = null;
});
const POSE_KEYS = Object.keys(POSES);
addEventListener('keyup', (e) => keys.delete(e.code));

const cam = { yaw: Math.PI, pitch: 0.28, dist: 3.6, target: new THREE.Vector3(0, 1.2, 0) };
let drag = null;
renderer.domElement.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY, moved: 0 }; });
addEventListener('pointermove', (e) => {
  if (!drag) return;
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
  drag.moved += Math.abs(dx) + Math.abs(dy);
  drag.x = e.clientX; drag.y = e.clientY;
  cam.yaw -= dx * 0.005; cam.pitch = THREE.MathUtils.clamp(cam.pitch + dy * 0.004, -0.4, 1.2);
});
addEventListener('pointerup', (e) => {
  if (drag && drag.moved < 5) clickPush(e);
  drag = null;
});
renderer.domElement.addEventListener('wheel', (e) => { cam.dist = THREE.MathUtils.clamp(cam.dist * (1 + Math.sign(e.deltaY) * 0.1), 1.6, 12); });

const raycaster = new THREE.Raycaster();
function clickPush(e) {
  const ndc = new THREE.Vector2((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  raycaster.setFromCamera(ndc, camera);
  const hit = raycaster.intersectObjects(pickables)[0];
  if (!hit) return;
  const dir = raycaster.ray.direction.clone(); dir.y = 0; dir.normalize();
  applyPush(hit.object.userData.part, dir, 35, hit.point);
}
function randomShove() {
  const a = Math.random() * Math.PI * 2;
  const dir = new THREE.Vector3(Math.sin(a), 0, Math.cos(a));
  // Sideways shoves are smaller: the controller recovers ~20 N·s laterally, ~70 N·s fore-aft.
  const side = Math.abs(dir.dot(ctrl.left));
  applyPush(P.chest, dir, THREE.MathUtils.lerp(55, 18, side));
}
function applyPush(part, dir, mag, at) {
  ragdoll.impulse(part, dir.clone().multiplyScalar(mag));
  const p = at || ctrl.state[part].com;
  pushArrow.position.copy(p).addScaledVector(dir, -0.7);
  pushArrow.setDirection(dir); pushArrow.setLength(0.6, 0.15, 0.08);
  pushArrow.visible = true; pushArrowT = 0.6;
}

// --- HUD -------------------------------------------------------------------
const $ = (id) => document.getElementById(id);
$('strength').addEventListener('input', (e) => {
  const v = +e.target.value / 100;
  $('strv').textContent = Math.round(v * 100) + '%';
  ragdoll.setStrength(v);
  if (v < 0.05) ctrl.setMode('fallen');
});
const MUSCLES = [['Hip L', P.lThigh], ['Hip R', P.rThigh], ['Knee L', P.lShin], ['Knee R', P.rShin], ['Ankle L', P.lFoot], ['Ankle R', P.rFoot], ['Spine', P.spine], ['Chest', P.chest], ['Shoulder L', P.lUpperArm], ['Shoulder R', P.rUpperArm]];
$('mlist').innerHTML = MUSCLES.map(([n], i) => `<div class="row"><span>${n}</span><span id="mv${i}"></span></div><div class="bar"><i id="mb${i}" style="width:0"></i></div>`).join('');
const MODE_LABEL = { stand: 'Standing (balance)', walk: 'Walking', crouch: 'Jump: crouch', launch: 'Jump: push-off', flight: 'Jump: airborne', land: 'Jump: landing', fallen: 'Fallen (limp)' };

// --- loop ------------------------------------------------------------------
let acc = 0, last = performance.now(), physMs = 0, effortS = new Array(PARTS.length).fill(0), overMax = 0, hudT = 0;
const camFwd = new THREE.Vector3();

// Camera-relative keyboard movement. Moving cancels any held pose.
function readKeys() {
  camFwd.set(-Math.sin(cam.yaw), 0, -Math.cos(cam.yaw));
  const right = new THREE.Vector3(-camFwd.z, 0, camFwd.x);
  const dir = new THREE.Vector3();
  if (keys.has('KeyW') || keys.has('ArrowUp')) dir.add(camFwd);
  if (keys.has('KeyS') || keys.has('ArrowDown')) dir.sub(camFwd);
  if (keys.has('KeyD') || keys.has('ArrowRight')) dir.add(right);
  if (keys.has('KeyA') || keys.has('ArrowLeft')) dir.sub(right);
  if (dir.lengthSq() > 0) { dir.normalize(); ctrl.input.pose = null; }
  ctrl.input.dir.copy(dir);
  ctrl.input.fast = keys.has('ShiftLeft') || keys.has('ShiftRight');
}

const auto = createAuto(ctrl, new URLSearchParams(location.search).has('auto'));
const toggleAuto = (v) => auto.toggle(v);

function frame(now) {
  const dtFrame = Math.min(0.1, (now - last) / 1000); last = now;
  tick(dtFrame);
  requestAnimationFrame(frame);
}

function tick(dtFrame) {
  acc += dtFrame;
  if (ctrl.mode === "fallen" && auto.on) ctrl.input.pose = null;
  if (auto.on) auto.run(dtFrame); else readKeys();

  const t0 = performance.now();
  let n = 0, eff = null;
  while (acc >= DT && n < MAX_SUBSTEPS) {
    ctrl.update(DT);
    world.step(DT);
    acc -= DT; n++;
  }
  if (n === MAX_SUBSTEPS) acc = 0; // can't keep up: slow motion instead of spiral
  if (n) eff = ragdoll.effort(DT);
  physMs = physMs * 0.9 + (performance.now() - t0) * 0.1;

  // Sync visuals.
  ragdoll.readState(ctrl.state);
  ctrl.state.forEach((s, i) => { partMeshes[i].group.position.copy(s.pos); partMeshes[i].group.quaternion.copy(s.rot); });
  for (const d of world.dynamics) syncBody(d.mesh, d.body);
  if (eff) eff.forEach((e, i) => { effortS[i] = effortS[i] * 0.85 + Math.min(1.2, e) * 0.15; });
  const showEffort = $('effort').checked;
  const partEffort = PARTS.map((_, i) => (showEffort ? Math.min(1, effortS[i === P.hips ? P.lThigh : i]) : 0));
  partMeshes.forEach((m, i) => { m.mat.color.copy(skin).lerp(new THREE.Color(0xff3b30), partEffort[i] * 0.85); });
  const showColliders = $('colliders').checked;
  partMeshes.forEach((m) => { m.group.visible = showColliders; });
  if (mannequin) {
    mannequin.object.visible = !showColliders || $('both').checked;
    mannequin.update(ctrl.state);
    mannequin.setEffort(partEffort);
  }

  const dbg = $('dbg').checked;
  for (const m of [comMarker, capMarker, footMarker, comLine]) m.visible = dbg;
  if (dbg) {
    const gy = ctrl.capture.y + 0.005;
    comMarker.position.set(ctrl.com.x, gy, ctrl.com.z);
    capMarker.position.set(ctrl.capture.x, gy, ctrl.capture.z);
    footMarker.position.set(ctrl.footTarget.x, gy, ctrl.footTarget.z);
    footMarker.visible = ctrl.mode === 'walk';
    comLine.geometry.setFromPoints([ctrl.com, comMarker.position]);
  }
  if (pushArrowT > 0) { pushArrowT -= dtFrame; pushArrow.visible = pushArrowT > 0; }

  // TPS camera: orbit behind/over the shoulder, smoothed follow of the pelvis.
  const hips = ctrl.state[P.hips].pos;
  cam.target.lerp(new THREE.Vector3(hips.x, hips.y + 0.45, hips.z), 1 - Math.exp(-dtFrame * 8));
  const off = new THREE.Vector3(Math.sin(cam.yaw) * Math.cos(cam.pitch), Math.sin(cam.pitch), Math.cos(cam.yaw) * Math.cos(cam.pitch)).multiplyScalar(cam.dist);
  const shoulder = new THREE.Vector3(Math.cos(cam.yaw), 0, -Math.sin(cam.yaw)).multiplyScalar(0.35);
  camera.position.copy(cam.target).add(off).add(shoulder);
  camera.position.y = Math.max(0.2, camera.position.y);
  camera.lookAt(cam.target.clone().add(shoulder));
  sun.position.set(hips.x + 4, 9, hips.z + 3); sun.target.position.copy(hips);

  // HUD (throttled).
  hudT += dtFrame;
  if (hudT > 0.1) {
    hudT = 0;
    for (const j of ragdoll.jointReport()) overMax = Math.max(overMax * 0.995, j.over);
    const v = Math.hypot(ctrl.comVel.x, ctrl.comVel.z);
    const poseLabel = ctrl.mode === 'stand' && ctrl.activePose && ctrl.poseW > 0 ? 'Pose: ' + POSES[ctrl.activePose].label : null;
    $('mode').textContent = poseLabel || MODE_LABEL[ctrl.mode] || ctrl.mode;
    $('auto').textContent = auto.on ? 'Auto: ' + auto.label : 'Manual (G = auto)';
    $('speed').textContent = v.toFixed(2) + ' m/s';
    $('vd').textContent = ctrl.vd.toFixed(2) + ' m/s';
    $('comh').textContent = ctrl.com.y.toFixed(2) + ' m';
    $('feet').textContent = (ctrl.contact[1] ? 'L' : '–') + ' ' + (ctrl.contact[-1] ? 'R' : '–');
    $('over').textContent = overMax.toFixed(1) + '°';
    $('perf').textContent = `${physMs.toFixed(1)} ms · ${n} × 240 Hz`;
    MUSCLES.forEach(([, i], k) => {
      const e = Math.min(1, effortS[i]);
      $('mv' + k).textContent = Math.round(e * 100) + '%';
      $('mb' + k).style.width = (e * 100).toFixed(0) + '%';
    });
  }

  renderer.render(scene, camera);
}
const CAPTURE = new URLSearchParams(location.search).has("capture");
// Capture mode: the recorder advances time explicitly via window.demo.tick(dt).
if (!CAPTURE) requestAnimationFrame(frame);

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

// Hooks for automated checks.
window.demo = { ctrl, ragdoll, keys, cam, tick, auto, toggleAuto };
