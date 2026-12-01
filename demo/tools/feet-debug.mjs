import { createWorld } from '/tmp/hoplite/workspace/demo/src/physics.js';
import { Ragdoll, P } from '/tmp/hoplite/workspace/demo/src/ragdoll.js';
import { Controller } from '/tmp/hoplite/workspace/demo/src/controller.js';
import * as THREE from 'three';
const DT=1/240; const w=await createWorld(); w.addStaticBox([60,0.5,60],[0,-0.5,0]);
const r=new Ragdoll(w,{position:[0,0.03,0]}); const c=new Controller(r); c.autoRespawn=false;
for(let k=0;k<1.1/DT;k++){c.update(DT);w.step(DT); if(k%24==0){const s=c.state;const fz=new THREE.Vector3(0,0,1).applyQuaternion(s[P.lFoot].rot);const sh=new THREE.Vector3(0,1,0).applyQuaternion(s[P.lShin].rot);const hp=new THREE.Vector3(0,1,0).applyQuaternion(s[P.hips].rot);
console.log((k*DT).toFixed(2),'comZ',c.com.z.toFixed(3),'footZ',s[P.lFoot].pos.z.toFixed(3),'footY',s[P.lFoot].pos.y.toFixed(3),'toePitchY',fz.y.toFixed(3),'shinLeanZ',sh.z.toFixed(3),'hipsUpZ',hp.z.toFixed(3),'chestUpZ',new THREE.Vector3(0,1,0).applyQuaternion(s[P.chest].rot).z.toFixed(3))}}
