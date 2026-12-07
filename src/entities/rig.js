import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';

const AX = [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1)];
const Y = new THREE.Vector3(0, 1, 0);
const Z = new THREE.Vector3(0, 0, 1);
const X = new THREE.Vector3(1, 0, 0);
const tmpQ = new THREE.Quaternion();
const tmpV = new THREE.Vector3();
const src = {};
const BONES = ['Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head', 'LeftArm', 'LeftForeArm', 'LeftHand', 'RightArm', 'RightForeArm', 'RightHand', 'LeftUpLeg', 'LeftLeg', 'LeftFoot', 'RightUpLeg', 'RightLeg', 'RightFoot'];

function b64ToBuffer(b64) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out.buffer;
}

function splitSkin(mesh) {
  const g = mesh.geometry;
  if (!g.attributes.skinIndex || mesh.skeleton.bones.length < 10) return false;
  const skinIdx = g.attributes.skinIndex;
  const skinW = g.attributes.skinWeight;
  const idx = g.index;
  const skinJoints = new Set();
  mesh.skeleton.bones.forEach((b, i) => {
    if (/Head$|LeftHand$|RightHand$/.test(b.name)) skinJoints.add(i);
  });
  const body = [];
  const skin = [];
  for (let t = 0; t < idx.count; t += 3) {
    let w = 0;
    for (let k = 0; k < 3; k++) {
      const v = idx.getX(t + k);
      for (let c = 0; c < 4; c++) {
        if (skinJoints.has(skinIdx.getComponent(v, c))) w += skinW.getComponent(v, c);
      }
    }
    const dst = w / 3 > 0.5 ? skin : body;
    dst.push(idx.getX(t), idx.getX(t + 1), idx.getX(t + 2));
  }
  g.setIndex([...body, ...skin]);
  g.clearGroups();
  g.addGroup(0, body.length, 0);
  g.addGroup(body.length, skin.length, 1);
  return true;
}

function prepare(key, gltf) {
  const scene = gltf.scene;
  scene.updateMatrixWorld(true);
  const B = (n) => scene.getObjectByName('mixamorig' + n);
  const wp = (b) => b.getWorldPosition(new THREE.Vector3());
  const toe = B('LeftToeBase');
  const foot = B('LeftFoot');
  const facing = toe && foot && wp(toe).z < wp(foot).z ? Math.PI : 0;
  const find = (bone, ref, want) => {
    const q0 = bone.quaternion.clone();
    const p0 = wp(ref);
    let best = null;
    let bestV = 0.02;
    for (const ax of AX) {
      bone.quaternion.copy(q0).multiply(tmpQ.setFromAxisAngle(ax, 0.5));
      scene.updateMatrixWorld(true);
      const v = wp(ref).sub(p0).applyAxisAngle(Y, facing).dot(want);
      if (Math.abs(v) > bestV) {
        bestV = Math.abs(v);
        best = { bone: bone.name, axis: ax.clone(), sign: Math.sign(v) };
      }
    }
    bone.quaternion.copy(q0);
    scene.updateMatrixWorld(true);
    return best;
  };
  const cal = {
    thighL: find(B('LeftUpLeg'), B('LeftLeg'), Z),
    thighR: find(B('RightUpLeg'), B('RightLeg'), Z),
    kneeL: find(B('LeftLeg'), B('LeftFoot'), Z.clone().negate()),
    kneeR: find(B('RightLeg'), B('RightFoot'), Z.clone().negate()),
    armFL: find(B('LeftArm'), B('LeftForeArm'), Z),
    armFR: find(B('RightArm'), B('RightForeArm'), Z),
    armUL: find(B('LeftArm'), B('LeftForeArm'), Y),
    armUR: find(B('RightArm'), B('RightForeArm'), Y),
    spine: find(B('Spine'), B('Neck'), Z),
    neck: find(B('Neck'), B('Head'), Z),
    tilt: find(B('Neck'), B('Head'), X),
  };
  scene.traverse((m) => {
    if (m.isSkinnedMesh && !/Joints/i.test(m.name) && !/visor/i.test(m.name)) splitSkin(m);
  });
  return { scene, clips: gltf.animations, facing, cal };
}

export function loadModels() {
  const data = window.__MODELS || {};
  const loader = new GLTFLoader();
  return Promise.all(
    Object.keys(data).map(
      (k) =>
        new Promise((res, rej) => {
          loader.parse(
            b64ToBuffer(data[k]),
            '',
            (g) => {
              src[k] = prepare(k, g);
              res();
            },
            rej
          );
        })
    )
  );
}

export function createRig(key, o = {}) {
  const S = src[key];
  if (!S) throw new Error('Модель не загружена: ' + key);
  const model = cloneSkinned(S.scene);
  const root = new THREE.Group();
  const inner = new THREE.Group();
  inner.rotation.y = S.facing;
  inner.add(model);
  root.add(inner);
  const bones = {};
  const meshes = [];
  let visorMat = null;
  model.traverse((m) => {
    if (m.isBone) bones[m.name.replace('mixamorig', '')] = m;
    if (m.isSkinnedMesh) {
      m.castShadow = true;
      m.frustumCulled = false;
      meshes.push(m);
    }
  });
  if (o.material) {
    for (const m of meshes) m.material = o.material;
  } else if (key === 'xbot') {
    const coat = new THREE.MeshStandardMaterial({ color: o.coat ?? 0x1c2b36, roughness: 0.72, metalness: 0.08 });
    const skin = new THREE.MeshStandardMaterial({ color: o.skin ?? 0xd9a98a, roughness: 0.6 });
    const joint = new THREE.MeshStandardMaterial({ color: 0x0b0c0f, roughness: 0.45, metalness: 0.5 });
    for (const m of meshes) m.material = /Joints/i.test(m.name) ? joint : [coat, skin];
  } else {
    visorMat = new THREE.MeshBasicMaterial({ color: o.visor ?? 0x0a0b0d });
    for (const m of meshes) {
      if (/visor/i.test(m.name)) {
        m.material = visorMat;
        m.castShadow = false;
      } else {
        const mat = m.material.clone();
        mat.color.set(o.coat ?? 0x8a8f96);
        m.material = mat;
      }
    }
  }
  const mixer = new THREE.AnimationMixer(model);
  const acts = {};
  for (const c of S.clips) {
    const n = c.name.toLowerCase();
    if (n === 'idle' || n === 'walk' || n === 'run') acts[n] = mixer.clipAction(c);
  }
  for (const a of Object.values(acts)) {
    a.enabled = true;
    a.setEffectiveWeight(0);
    a.play();
  }
  acts.idle.setEffectiveWeight(1);
  const info = {};
  root.updateMatrixWorld(true);
  for (const n of ['Head', 'Neck', 'Spine2', 'Hips', 'RightHand', 'LeftHand']) {
    if (bones[n]) info[n] = bones[n].getWorldPosition(new THREE.Vector3());
  }
  const w = { idle: 1, walk: 0, run: 0, kneel: 0, cast: 0, wind: 0, hunch: 0 };
  const rot = (c, a) => {
    if (!c || !a) return;
    bones[c.bone.replace('mixamorig', '')].quaternion.multiply(tmpQ.setFromAxisAngle(c.axis, c.sign * a));
  };
  return {
    root, model, inner, bones, info, mixer, acts, cal: S.cal, w, visorMat,
    attach(boneName, obj, pos, euler = [0, 0, 0]) {
      const bone = bones[boneName];
      root.updateMatrixWorld(true);
      obj.position.copy(bone.worldToLocal(tmpV.set(pos[0], pos[1], pos[2])));
      obj.quaternion.copy(bone.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(euler[0], euler[1], euler[2]))));
      obj.scale.setScalar(1 / bone.getWorldScale(tmpV).x);
      bone.add(obj);
    },
    update(dt, speed, pose = {}) {
      const run = speed > 3.4;
      const walk = speed > 0.25 && !run;
      const k = Math.min(1, dt * 8);
      w.idle += ((walk || run ? 0 : 1) - w.idle) * k;
      w.walk += ((walk ? 1 : 0) - w.walk) * k;
      w.run += ((run ? 1 : 0) - w.run) * k;
      acts.idle.setEffectiveWeight(w.idle);
      acts.walk.setEffectiveWeight(w.walk);
      acts.run.setEffectiveWeight(w.run);
      acts.walk.timeScale = Math.max(0.8, Math.min(2.1, speed / 1.6));
      acts.run.timeScale = Math.max(0.8, Math.min(1.5, speed / 4.8));
      mixer.update(dt);
      const kp = Math.min(1, dt * 7);
      w.kneel += ((pose.kneel ? 1 : 0) - w.kneel) * kp;
      w.cast += ((pose.cast ? 1 : 0) - w.cast) * kp;
      w.wind += ((pose.wind ? 1 : 0) - w.wind) * kp;
      w.hunch += ((pose.hunch ? 1 : 0) - w.hunch) * kp;
      const C = S.cal;
      if (w.kneel > 0.01) {
        rot(C.thighL, 1.3 * w.kneel);
        rot(C.thighR, 1.3 * w.kneel);
        rot(C.kneeL, 1.9 * w.kneel);
        rot(C.kneeR, 1.9 * w.kneel);
        rot(C.spine, 0.3 * w.kneel);
        rot(C.armFL, 0.3 * w.kneel);
        rot(C.armFR, 0.3 * w.kneel);
      }
      if (w.cast > 0.01) rot(C.armFR, 1.35 * w.cast);
      if (w.wind > 0.01) {
        rot(C.armUL, 2.4 * w.wind);
        rot(C.armUR, 2.4 * w.wind);
        rot(C.spine, -0.12 * w.wind);
      }
      if (w.hunch > 0.01) {
        rot(C.spine, 0.28 * w.hunch);
        rot(C.neck, 0.25 * w.hunch);
        rot(C.tilt, 0.2 * w.hunch);
      }
      inner.position.y = -0.5 * w.kneel;
      if (pose.roll >= 0) {
        inner.rotation.x = pose.roll * Math.PI * 2;
        inner.position.y = -0.35;
      } else {
        inner.rotation.x = 0;
      }
    },
  };
}
