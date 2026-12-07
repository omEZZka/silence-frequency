import * as THREE from 'three';

const std = (color, rough = 0.8, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: rough, ...extra });

export function buildHumanoid(o = {}) {
  const root = new THREE.Group();
  const hips = new THREE.Group();
  hips.position.y = 0.92;
  root.add(hips);
  const pale = !!o.pale;
  const mats = {
    coat: pale ? o.paleMat : std(o.coat ?? 0x1d2b35, 0.75),
    skin: pale ? o.paleMat : std(o.skin ?? 0xd9a98a, 0.7),
    dark: pale ? o.paleMat : std(o.pants ?? 0x14171c, 0.85),
    accent: pale ? o.paleMat : std(o.accent ?? 0xc0281e, 0.6, { emissive: o.accent ?? 0xc0281e, emissiveIntensity: 0.3 }),
  };
  const add = (geo, mat, x, y, z, parent) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    parent.add(m);
    return m;
  };
  const torso = add(new THREE.CylinderGeometry(0.19, 0.27, 0.78, 10), mats.coat, 0, 0.42, 0, hips);
  const skirt = add(new THREE.CylinderGeometry(0.27, 0.37, 0.5, 10), mats.coat, 0, -0.2, 0, hips);
  const chest = add(new THREE.BoxGeometry(0.52, 0.2, 0.27), mats.coat, 0, 0.74, 0, hips);
  const neck = new THREE.Group();
  neck.position.set(0, 0.9, 0);
  hips.add(neck);
  const head = add(new THREE.SphereGeometry(0.16, 14, 12), mats.skin, 0, 0.14, 0, neck);
  const armL = new THREE.Group();
  armL.position.set(-0.3, 0.76, 0);
  hips.add(armL);
  const armR = new THREE.Group();
  armR.position.set(0.3, 0.76, 0);
  hips.add(armR);
  add(new THREE.BoxGeometry(0.11, 0.62, 0.12), mats.coat, 0, -0.3, 0, armL);
  add(new THREE.BoxGeometry(0.11, 0.62, 0.12), mats.coat, 0, -0.3, 0, armR);
  const legL = new THREE.Group();
  legL.position.set(-0.11, 0, 0);
  hips.add(legL);
  const legR = new THREE.Group();
  legR.position.set(0.11, 0, 0);
  hips.add(legR);
  add(new THREE.BoxGeometry(0.13, 0.92, 0.15), mats.dark, 0, -0.46, 0, legL);
  add(new THREE.BoxGeometry(0.13, 0.92, 0.15), mats.dark, 0, -0.46, 0, legR);
  const h = { root, hips, torso, skirt, chest, neck, head, armL, armR, legL, legR, mats, phase: Math.random() * 6, phase0: Math.random() * 6 };
  if (!pale) {
    const hair = add(new THREE.SphereGeometry(0.172, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.56), std(o.hair ?? 0x1a1210, 0.9), 0, 0.15, -0.012, neck);
    hair.rotation.x = -0.25;
    if (o.headphones) {
      const hp = std(0x101216, 0.4, { metalness: 0.5 });
      add(new THREE.CylinderGeometry(0.07, 0.07, 0.05, 12).rotateZ(Math.PI / 2), hp, -0.165, 0.14, 0, neck);
      add(new THREE.CylinderGeometry(0.07, 0.07, 0.05, 12).rotateZ(Math.PI / 2), hp, 0.165, 0.14, 0, neck);
      add(new THREE.TorusGeometry(0.175, 0.016, 6, 16, Math.PI), hp, 0, 0.15, 0, neck);
    }
    if (o.scarf) add(new THREE.TorusGeometry(0.17, 0.055, 8, 16).rotateX(Math.PI / 2), mats.accent, 0, 0.86, 0, hips);
    if (o.hood) {
      const hood = add(new THREE.SphereGeometry(0.215, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.7), mats.coat, 0, 0.15, -0.03, neck);
      hood.rotation.x = -0.35;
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
    h.phase += dt * (3 + speed * 1.55);
  }
  const s = Math.sin(h.phase);
  const sw = s * (0.1 + 0.8 * amp);
  let hipY = 0.92 + Math.abs(Math.cos(h.phase)) * 0.05 * amp + Math.sin(now * 1.6 + h.phase0) * 0.006;
  let lean = 0.04 + amp * 0.18;
  let lL = sw;
  let lR = -sw;
  let aL = -sw * 0.8;
  let aR = sw * 0.8;
  if (o.kneel) {
    hipY = 0.56;
    lL = -1.35;
    lR = -1.35;
    lean = 0.3;
    aL = -0.5;
    aR = -0.5;
  }
  if (o.cast) {
    aR = -1.5;
    aL = -0.35;
    lean = 0.02;
  }
  if (o.wind) {
    aL = -2.6;
    aR = -2.6;
    lean = -0.15;
  }
  if (o.forgotten && !o.kneel) {
    aL = -0.25 + s * 0.15;
    aR = -0.25 - s * 0.15;
    lean = 0.28;
    h.neck.rotation.z = 0.25 + Math.sin(now * 0.7 + h.phase0) * 0.1;
  } else {
    h.neck.rotation.z = 0;
  }
  if (o.roll >= 0) {
    h.hips.rotation.x = o.roll * Math.PI * 2;
    hipY = 0.55;
  } else {
    h.hips.rotation.x = lean;
  }
  h.hips.position.y = hipY;
  h.legL.rotation.x = lL;
  h.legR.rotation.x = lR;
  h.armL.rotation.x = aL;
  h.armR.rotation.x = aR;
}
