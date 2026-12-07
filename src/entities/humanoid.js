import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const HIP = 0.94;
const C = new THREE.Color();
const M = new THREE.Matrix4();
const Q = new THREE.Quaternion();
const E = new THREE.Euler();
const V = new THREE.Vector3();
const S = new THREE.Vector3();

function P(geo, color, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
  M.compose(V.set(x, y, z), Q.setFromEuler(E.set(rx, ry, rz)), S.set(sx, sy, sz));
  geo.applyMatrix4(M);
  C.set(color);
  const n = geo.attributes.position.count;
  const col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    col[i * 3] = C.r;
    col[i * 3 + 1] = C.g;
    col[i * 3 + 2] = C.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return geo;
}

function bone(parent, parts, mat, x = 0, y = 0, z = 0) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  if (parts.length) {
    const geo = mergeGeometries(parts, false);
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = true;
    g.add(m);
  }
  parent.add(g);
  return g;
}

function frustum(rb, rt, y0, y1, color, sz = 0.7) {
  return P(new THREE.CylinderGeometry(rt, rb, y1 - y0, 14, 1, false), color, 0, (y0 + y1) / 2, 0, 0, 0, 0, 1, 1, sz);
}

export function buildHumanoid(o = {}) {
  const pale = !!o.pale;
  const k = (c) => (pale ? 0xffffff : c);
  const mat = o.material || new THREE.MeshStandardMaterial({ vertexColors: true, roughness: pale ? 0.95 : 0.8, metalness: 0.02 });
  const coat = k(o.coat ?? 0x1d2b35);
  const skin = k(o.skin ?? 0xd9a98a);
  const hair = k(o.hair ?? 0x1a1210);
  const pants = k(o.pants ?? 0x14171c);
  const boots = k(o.boots ?? 0x0b0c0e);
  const accent = k(o.accent ?? 0xc0281e);
  const trim = k(o.trim ?? 0x0d1216);
  const long = o.long !== false;
  const stretch = o.stretch ?? 1;

  const root = new THREE.Group();
  const hips = new THREE.Group();
  hips.position.y = HIP;
  root.add(hips);

  const spine = [];
  if (long) spine.push(frustum(0.205, 0.168, -0.4, -0.02, coat));
  else spine.push(frustum(0.19, 0.168, -0.12, -0.02, coat));
  spine.push(frustum(0.168, 0.182, -0.02, 0.24, coat));
  spine.push(frustum(0.182, 0.196, 0.24, 0.42, coat));
  spine.push(frustum(0.196, 0.08, 0.42, 0.535, coat));
  spine.push(P(new THREE.SphereGeometry(0.08, 10, 8), coat, -0.2, 0.43, 0));
  spine.push(P(new THREE.SphereGeometry(0.08, 10, 8), coat, 0.2, 0.43, 0));
  spine.push(P(new THREE.TorusGeometry(0.17, 0.02, 6, 16), trim, 0, 0.03, 0, Math.PI / 2, 0, 0, 1, 0.72, 1));
  spine.push(P(new THREE.BoxGeometry(0.05, 0.04, 0.02), k(0x8a8f96), 0, 0.03, 0.122));
  spine.push(P(new THREE.TorusGeometry(0.082, 0.03, 6, 14), k(o.collar ?? o.coat ?? 0x1d2b35), 0, 0.515, 0, Math.PI / 2, 0, 0, 1, 0.9, 1));
  spine.push(P(new THREE.BoxGeometry(0.012, 0.38, 0.012), trim, 0, 0.22, 0.134));
  spine.push(P(new THREE.BoxGeometry(0.085, 0.03, 0.012), trim, -0.105, long ? -0.12 : 0.0, 0.128));
  spine.push(P(new THREE.BoxGeometry(0.085, 0.03, 0.012), trim, 0.105, long ? -0.12 : 0.0, 0.128));
  if (o.vest) {
    spine.push(P(new THREE.BoxGeometry(0.37, 0.035, 0.014), k(0xd8e04a), 0, 0.3, 0.132));
    spine.push(P(new THREE.BoxGeometry(0.36, 0.035, 0.014), k(0xd8e04a), 0, 0.13, 0.127));
    spine.push(P(new THREE.BoxGeometry(0.37, 0.035, 0.014), k(0xd8e04a), 0, 0.3, -0.132));
  }
  if (o.scarf) spine.push(P(new THREE.TorusGeometry(0.098, 0.042, 8, 16), accent, 0, 0.5, 0, Math.PI / 2));
  if (o.pack) {
    spine.push(P(new THREE.BoxGeometry(0.3, 0.38, 0.15), k(0x2a2f33), 0, 0.26, -0.2));
    spine.push(P(new THREE.BoxGeometry(0.24, 0.05, 0.16), k(0x1b1f22), 0, 0.46, -0.2));
    spine.push(P(new THREE.BoxGeometry(0.035, 0.36, 0.012), k(0x1b1f22), -0.1, 0.28, 0.135));
    spine.push(P(new THREE.BoxGeometry(0.035, 0.36, 0.012), k(0x1b1f22), 0.1, 0.28, 0.135));
    spine.push(P(new THREE.CylinderGeometry(0.007, 0.01, 0.9, 5), k(0x2a2f33), 0.11, 0.85, -0.22));
    spine.push(P(new THREE.BoxGeometry(0.16, 0.12, 0.012), k(0x121416), 0, 0.2, -0.279));
  }
  const spineG = bone(hips, spine, mat);

  const leg = (s) => {
    const thigh = bone(hips, [P(new THREE.CapsuleGeometry(0.078, 0.3, 4, 8), pants, 0, -0.22, 0)], mat, s * 0.095, 0, 0);
    const knee = bone(thigh, [
      P(new THREE.CapsuleGeometry(0.062, 0.3, 4, 8), pants, 0, -0.2, 0),
      P(new THREE.BoxGeometry(0.105, 0.1, 0.27), boots, 0, -0.435, 0.045),
      P(new THREE.SphereGeometry(0.052, 8, 6), boots, 0, -0.44, 0.14, 0, 0, 0, 1, 0.85, 1.3),
    ], mat, 0, -0.44, 0);
    return [thigh, knee];
  };
  const [thighL, kneeL] = leg(-1);
  const [thighR, kneeR] = leg(1);

  const arm = (s) => {
    const sh = bone(spineG, [P(new THREE.CapsuleGeometry(0.052, 0.22, 4, 8), coat, 0, -0.14, 0)], mat, s * 0.215, 0.44, 0);
    const el = bone(sh, [
      P(new THREE.CapsuleGeometry(0.045, 0.22 * stretch, 4, 8), coat, 0, -0.14 * stretch, 0),
      P(new THREE.CylinderGeometry(0.05, 0.05, 0.035, 10), trim, 0, -0.265 * stretch, 0),
      P(new THREE.SphereGeometry(0.043, 8, 6), skin, 0, -0.315 * stretch, 0, 0, 0, 0, 0.9, 1.15, 0.7),
    ], mat, 0, -0.3, 0);
    return [sh, el];
  };
  const [shoulderL, elbowL] = arm(-1);
  const [shoulderR, elbowR] = arm(1);

  const head = [];
  head.push(P(new THREE.CylinderGeometry(0.048, 0.055, 0.1, 10), skin, 0, 0.04, 0));
  head.push(P(new THREE.SphereGeometry(0.105, 16, 12), skin, 0, 0.165, 0, 0, 0, 0, 0.95, 1.12, 1.02));
  if (!pale) {
    head.push(P(new THREE.SphereGeometry(0.07, 10, 8), skin, 0, 0.105, 0.03, 0, 0, 0, 0.95, 0.9, 0.9));
    head.push(P(new THREE.ConeGeometry(0.016, 0.045, 6), skin, 0, 0.155, 0.108, Math.PI / 2));
    head.push(P(new THREE.SphereGeometry(0.014, 8, 6), 0x0c0c0e, -0.038, 0.18, 0.093));
    head.push(P(new THREE.SphereGeometry(0.014, 8, 6), 0x0c0c0e, 0.038, 0.18, 0.093));
    head.push(P(new THREE.BoxGeometry(0.034, 0.007, 0.01), hair, -0.038, 0.206, 0.094));
    head.push(P(new THREE.BoxGeometry(0.034, 0.007, 0.01), hair, 0.038, 0.206, 0.094));
    head.push(P(new THREE.BoxGeometry(0.036, 0.006, 0.006), 0x5a2a22, 0, 0.115, 0.098));
    head.push(P(new THREE.SphereGeometry(0.022, 6, 6), skin, -0.1, 0.165, 0, 0, 0, 0, 0.5, 1, 0.8));
    head.push(P(new THREE.SphereGeometry(0.022, 6, 6), skin, 0.1, 0.165, 0, 0, 0, 0, 0.5, 1, 0.8));
    head.push(P(new THREE.SphereGeometry(0.112, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.58), hair, 0, 0.17, 0, -0.3, 0, 0, 0.98, 1.1, 1.05));
    if (o.longHair) head.push(P(new THREE.SphereGeometry(0.1, 10, 8), hair, 0, 0.12, -0.055, 0, 0, 0, 0.95, 1.25, 0.7));
    if (o.bun) head.push(P(new THREE.SphereGeometry(0.055, 10, 8), hair, 0, 0.21, -0.11));
    if (o.glasses) {
      head.push(P(new THREE.TorusGeometry(0.026, 0.004, 6, 14), 0x1a1a1c, -0.038, 0.18, 0.102));
      head.push(P(new THREE.TorusGeometry(0.026, 0.004, 6, 14), 0x1a1a1c, 0.038, 0.18, 0.102));
      head.push(P(new THREE.BoxGeometry(0.024, 0.004, 0.004), 0x1a1a1c, 0, 0.182, 0.102));
    }
    if (o.hardhat) {
      head.push(P(new THREE.SphereGeometry(0.125, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.5), o.hardhat, 0, 0.2, 0));
      head.push(P(new THREE.CylinderGeometry(0.15, 0.15, 0.012, 14), o.hardhat, 0, 0.2, 0));
      head.push(P(new THREE.BoxGeometry(0.12, 0.012, 0.07), o.hardhat, 0, 0.2, 0.13));
    }
    if (o.headphones) {
      const hp = 0x101216;
      head.push(P(new THREE.CylinderGeometry(0.046, 0.046, 0.034, 12), hp, -0.112, 0.17, 0, 0, 0, Math.PI / 2));
      head.push(P(new THREE.CylinderGeometry(0.046, 0.046, 0.034, 12), hp, 0.112, 0.17, 0, 0, 0, Math.PI / 2));
      head.push(P(new THREE.TorusGeometry(0.118, 0.012, 6, 16, Math.PI), hp, 0, 0.175, 0));
      head.push(P(new THREE.CylinderGeometry(0.006, 0.006, 0.1, 5), hp, -0.1, 0.135, 0.06, 1.1, 0, 0));
    }
    if (o.hood) {
      head.push(P(new THREE.SphereGeometry(0.135, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.66), coat, 0, 0.17, -0.01, -0.25));
      head.push(P(new THREE.BoxGeometry(0.15, 0.12, 0.03), 0x050506, 0, 0.15, 0.085));
    }
  }
  const neck = bone(spineG, head, mat, 0, 0.53, 0);

  const h = {
    root, hips, spine: spineG, neck, thighL, thighR, kneeL, kneeR, shoulderL, shoulderR, elbowL, elbowR,
    mats: { body: mat }, phase: Math.random() * 6, phase0: Math.random() * 6, eyes: null, scarfTail: null, tatters: null,
    dial: null, dialMat: null, tip: null, tipMat: null, antTip: null, glowMat: null,
  };

  if (pale) {
    const em = new THREE.MeshStandardMaterial({ color: 0x0a0a0a, roughness: 0.4 });
    h.eyes = new THREE.Group();
    for (const sx of [-0.038, 0.038]) {
      const e = new THREE.Mesh(new THREE.SphereGeometry(0.016, 8, 6), em);
      e.position.set(sx, 0.18, 0.09);
      h.eyes.add(e);
    }
    h.eyes.scale.setScalar(0.001);
    neck.add(h.eyes);
    h.tatters = [];
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.4;
      const g = bone(hips, [P(new THREE.BoxGeometry(0.06, 0.3 + (i % 3) * 0.07, 0.012), 0xffffff, 0, -0.15, 0)], mat, Math.cos(a) * 0.19, -0.36, Math.sin(a) * 0.135);
      g.rotation.y = -a;
      h.tatters.push(g);
    }
    for (const el of [elbowL, elbowR]) {
      const g = bone(el, [P(new THREE.BoxGeometry(0.045, 0.26, 0.01), 0xffffff, 0, -0.13, 0)], mat, 0, -0.2 * stretch, -0.03);
      h.tatters.push(g);
    }
  }
  if (o.scarf) {
    h.scarfTail = bone(spineG, [
      P(new THREE.BoxGeometry(0.075, 0.34, 0.025), accent, 0, -0.17, 0),
      P(new THREE.BoxGeometry(0.07, 0.05, 0.027), k(0x8f1c14), 0, -0.35, 0),
    ], mat, 0.06, 0.49, -0.115);
  }
  if (o.pack) {
    h.dialMat = new THREE.MeshBasicMaterial({ color: 0x59f3ff });
    h.dial = new THREE.Mesh(new THREE.CircleGeometry(0.055, 16), h.dialMat);
    h.dial.position.set(0, 0.33, -0.277);
    h.dial.rotation.y = Math.PI;
    spineG.add(h.dial);
    h.antTip = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 6), h.dialMat);
    h.antTip.position.set(0.11, 1.3, -0.22);
    spineG.add(h.antTip);
  }
  if (o.device) {
    elbowR.add(new THREE.Mesh(P(new THREE.BoxGeometry(0.06, 0.14, 0.08), 0x2a2f33, 0, -0.37, 0.045), mat));
    h.tipMat = new THREE.MeshBasicMaterial({ color: 0x59f3ff });
    h.tip = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 6), h.tipMat);
    h.tip.position.set(0, -0.455, 0.045);
    elbowR.add(h.tip);
  }
  if (o.goggles) {
    h.glowMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 0.15, 0.1) });
    for (const sx of [-0.04, 0.04]) {
      const m = new THREE.Mesh(new THREE.CircleGeometry(0.024, 12), h.glowMat);
      m.position.set(sx, 0.185, 0.102);
      neck.add(m);
    }
  }
  root.scale.setScalar(o.scale ?? 1);
  return h;
}

export function animateHumanoid(h, dt, speed, o = {}) {
  const amp = Math.min(1, speed / 6.5);
  const now = performance.now() * 0.001;
  if (o.forgotten) {
    h.phase += dt * (speed > 0.1 ? 5.5 : 1.2);
    h.phase = Math.round(h.phase * 6) / 6;
  } else {
    h.phase += dt * (3.2 + speed * 1.5);
  }
  const s = Math.sin(h.phase);
  const c = Math.cos(h.phase);
  const sw = s * (0.08 + 0.7 * amp);
  let hipY = HIP - 0.02 * amp + Math.abs(c) * 0.035 * amp + Math.sin(now * 1.6 + h.phase0) * 0.006;
  let lean = 0.03 + amp * 0.16;
  let tL = sw;
  let tR = -sw;
  let kL = Math.max(0, -c) * amp * 1.1 + 0.04;
  let kR = Math.max(0, c) * amp * 1.1 + 0.04;
  let aL = -sw * 0.8;
  let aR = sw * 0.8;
  let eL = -(0.15 + amp * 0.55);
  let eR = -(0.15 + amp * 0.55);
  if (o.kneel) {
    hipY = 0.5;
    tL = -1.5;
    tR = -1.5;
    kL = 1.9;
    kR = 1.9;
    lean = 0.25;
    aL = -0.5;
    aR = -0.5;
  }
  if (o.cast) {
    aR = -1.45;
    eR = -0.1;
    aL = -0.3;
    eL = -0.6;
    lean = 0.02;
  }
  if (o.wind) {
    aL = -2.5;
    aR = -2.5;
    eL = -0.3;
    eR = -0.3;
    lean = -0.12;
  }
  if (o.forgotten && !o.kneel) {
    aL = -0.2 + s * 0.12;
    aR = -0.2 - s * 0.12;
    eL = -0.25;
    eR = -0.25;
    lean = 0.26;
    h.neck.rotation.z = 0.22 + Math.sin(now * 0.7 + h.phase0) * 0.1;
    h.neck.rotation.x = 0.2;
  } else {
    h.neck.rotation.z = 0;
    h.neck.rotation.x = -lean * 0.3;
  }
  if (o.roll >= 0) {
    h.hips.rotation.x = o.roll * Math.PI * 2;
    hipY = 0.5;
  } else {
    h.hips.rotation.x = 0;
  }
  h.spine.rotation.x = lean;
  h.spine.rotation.y = s * 0.08 * amp;
  h.hips.position.y = hipY;
  h.thighL.rotation.x = tL;
  h.thighR.rotation.x = tR;
  h.kneeL.rotation.x = kL;
  h.kneeR.rotation.x = kR;
  h.shoulderL.rotation.x = aL;
  h.shoulderR.rotation.x = aR;
  h.elbowL.rotation.x = eL;
  h.elbowR.rotation.x = eR;
  if (h.scarfTail) h.scarfTail.rotation.x = 0.12 + amp * 0.75 + Math.sin(now * 3 + h.phase0) * 0.05;
  if (h.tatters) {
    for (let i = 0; i < h.tatters.length; i++) h.tatters[i].rotation.x = 0.08 + Math.sin(now * 2 + i * 1.7) * 0.12 + amp * 0.4;
  }
}
