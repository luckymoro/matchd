// Skins the user's mannequin (Mixamo rig, public/models/mannequin.fbx) onto the
// 16 physics bodies every frame. Mapped bones take their body's rotation; all
// other bones (fingers, toes, clavicles, neck) keep their rest pose relative to
// their parent, so the whole pose comes from Jolt.
import * as THREE from 'three';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { PARTS, P } from './ragdoll.js';

const HEIGHT = 1.78;

// bone -> physics part; `to` is the bone whose direction the physics segment follows.
const MAP = {
  Hips: { part: P.hips },
  Spine1: { part: P.spine },
  Spine2: { part: P.chest },
  Neck: { part: P.head },
  LeftArm: { part: P.lUpperArm, to: 'LeftForeArm', toPart: P.lLowerArm },
  LeftForeArm: { part: P.lLowerArm, to: 'LeftHand', toPart: P.lHand },
  LeftHand: { part: P.lHand, to: 'LeftHandMiddle1', dir: 1 },
  RightArm: { part: P.rUpperArm, to: 'RightForeArm', toPart: P.rLowerArm },
  RightForeArm: { part: P.rLowerArm, to: 'RightHand', toPart: P.rHand },
  RightHand: { part: P.rHand, to: 'RightHandMiddle1', dir: -1 },
  LeftUpLeg: { part: P.lThigh, to: 'LeftLeg', toPart: P.lShin },
  LeftLeg: { part: P.lShin, to: 'LeftFoot', toPart: P.lFoot },
  LeftFoot: { part: P.lFoot },
  RightUpLeg: { part: P.rThigh, to: 'RightLeg', toPart: P.rShin },
  RightLeg: { part: P.rShin, to: 'RightFoot', toPart: P.rFoot },
  RightFoot: { part: P.rFoot },
};

// Which physics part a bone's vertices belong to (for effort colouring).
function partOfBone(name) {
  const n = name.replace('mixamorig', '');
  if (MAP[n]) return MAP[n].part;
  if (n === 'Spine') return P.hips;
  if (/Shoulder$/.test(n)) return P.chest;
  if (n.startsWith('Head')) return P.head;
  if (n.startsWith('LeftHand')) return P.lHand;
  if (n.startsWith('RightHand')) return P.rHand;
  if (n.startsWith('LeftToe')) return P.lFoot;
  if (n.startsWith('RightToe')) return P.rFoot;
  return P.hips;
}

function effortMaterial(boneParts) {
  const mat = new THREE.MeshStandardMaterial({ color: 0xc9ced6, roughness: 0.42, metalness: 0.08 });
  const uniforms = { partEffort: { value: new Float32Array(PARTS.length) }, effortColor: { value: new THREE.Color(0xff3b30) } };
  const lut = boneParts.map((p) => p.toFixed(1)).join(',');
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
uniform float partEffort[${PARTS.length}];
varying float vEffort;
const float BONE_PART[${boneParts.length}] = float[](${lut});
float effortOf(float b) { return partEffort[int(BONE_PART[int(b)])]; }`)
      .replace('#include <skinning_vertex>', `#include <skinning_vertex>
vEffort = effortOf(skinIndex.x) * skinWeight.x + effortOf(skinIndex.y) * skinWeight.y
        + effortOf(skinIndex.z) * skinWeight.z + effortOf(skinIndex.w) * skinWeight.w;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vEffort;\nuniform vec3 effortColor;')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = mix(diffuseColor.rgb, effortColor, clamp(vEffort, 0.0, 1.0) * 0.85);');
  };
  return { mat, uniforms };
}

export async function loadMannequin(url) {
  const root = await new FBXLoader().loadAsync(url);
  root.updateMatrixWorld(true);
  let headTop = 0;
  root.traverse((o) => { if (o.isBone && /HeadTop_End$/.test(o.name)) headTop = new THREE.Vector3().setFromMatrixPosition(o.matrixWorld).y; });
  const scale = HEIGHT / headTop;
  root.scale.setScalar(scale);
  root.updateMatrixWorld(true);

  // Rest data (world space, scaled). Some bones appear twice (nested duplicates):
  // only the outermost one is driven.
  const bones = [], byName = {};
  root.traverse((o) => {
    if (!o.isBone) return;
    const n = o.name.replace('mixamorig', '');
    const rec = { bone: o, restQ: o.getWorldQuaternion(new THREE.Quaternion()), restP: o.getWorldPosition(new THREE.Vector3()), restLocalQ: o.quaternion.clone() };
    if (!byName[n]) { byName[n] = rec; if (MAP[n]) rec.map = MAP[n]; }
    bones.push(rec);
  });

  // Correction so each limb bone points along its physics segment in the rest pose.
  const down = new THREE.Vector3(0, -1, 0);
  for (const rec of bones) {
    const m = rec.map;
    rec.corr = new THREE.Quaternion();
    if (!m || !m.to || !byName[m.to]) continue;
    const boneDir = byName[m.to].restP.clone().sub(rec.restP).normalize();
    let physDir;
    if (m.toPart !== undefined) physDir = new THREE.Vector3(...PARTS[m.toPart].origin).sub(new THREE.Vector3(...PARTS[m.part].origin)).normalize();
    else physDir = new THREE.Vector3(0.1736 * m.dir, -0.9848, 0); // hands continue the forearm
    if (m.part === P.lThigh || m.part === P.rThigh || m.part === P.lShin || m.part === P.rShin) physDir = down;
    rec.corr.setFromUnitVectors(boneDir, physDir);
  }
  const hipsRec = byName.Hips;
  hipsRec.offset = hipsRec.restP.clone().sub(new THREE.Vector3(...PARTS[P.hips].origin));

  const materials = [];
  root.traverse((o) => {
    if (!o.isSkinnedMesh) return;
    const { mat, uniforms } = effortMaterial(o.skeleton.bones.map((b) => partOfBone(b.name)));
    o.material = mat;
    o.castShadow = true; o.receiveShadow = true;
    o.frustumCulled = false;
    materials.push(uniforms);
  });

  const _q = new THREE.Quaternion(), _pw = new THREE.Quaternion();
  const worldQ = new Map();
  const invScale = 1 / scale;

  return {
    object: root,
    // state[i] = { pos, rot } of physics body i (world).
    update(state) {
      worldQ.clear();
      for (const rec of bones) {
        const b = rec.bone;
        const parentQ = worldQ.get(b.parent) || _pw.identity();
        let wq;
        if (rec.map) {
          wq = state[rec.map.part].rot.clone().multiply(rec.corr).multiply(rec.restQ);
          b.quaternion.copy(_q.copy(parentQ).invert().multiply(wq));
        } else {
          b.quaternion.copy(rec.restLocalQ);
          wq = parentQ.clone().multiply(b.quaternion);
        }
        worldQ.set(b, wq);
        if (rec === hipsRec) {
          const s = state[P.hips];
          b.position.copy(rec.offset).applyQuaternion(s.rot).add(s.pos).multiplyScalar(invScale);
        }
      }
    },
    setEffort(effort) {
      for (const u of materials) for (let i = 0; i < effort.length; i++) u.partEffort.value[i] = Math.min(1, effort[i]);
    },
  };
}
