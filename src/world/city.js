import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { FX } from '../gfx/renderer.js';
import * as M from '../gfx/materials.js';

const aabb = (x, z, w, d, h) => ({ x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2, h });
const LAMP_KINDS = [
  { color: 0xffa64d, power: 190, dist: 26, bulb: 4.5, cone: 1 },
  { color: 0xcfe6ff, power: 160, dist: 26, bulb: 4, cone: 0.9 },
  { color: 0xffc27a, power: 800, dist: 52, bulb: 7, cone: 1.3 },
];
const SIGN_POOL = [
  ['БАР ПРИЛИВ', '#ff3b6b'],
  ['АПТЕКА', '#3dff8a'],
  ['24 ЧАСА', '#59f3ff'],
  ['ПРОДУКТЫ', '#ffb347'],
  ['ГАСТРОНОМ', '#ffb347'],
  ['ПАРИКМАХЕРСКАЯ', '#ff6ad5'],
  ['ЛОМБАРД', '#ffe45c'],
  ['ТАКСИ', '#3dff8a'],
  ['МОРЕПРОДУКТЫ', '#59f3ff'],
  ['КИНО', '#ff4040'],
  ['ШИНОМОНТАЖ', '#ffb347'],
  ['КАФЕ', '#ff6ad5'],
  ['КНИГИ', '#59f3ff'],
  ['ПОЧТА', '#ffb347'],
];

export function buildCity(scene, sky) {
  const R = M.rng(90210);
  const colliders = [];
  const lamps = [];
  const blinkers = [];
  const signs = [];
  const erased = [];
  const voidDiscs = [];
  const VP = { x: 67.5, z: -67.5 };
  const radios = [];
  const fires = [];
  const facadeTex = [];
  for (let i = 0; i < 8; i++) facadeTex.push(M.makeFacade(i));

  const B = {
    facade: [[], [], [], [], [], [], [], []],
    shop: [],
    dark: [],
    concrete: [],
    brick: [],
    steel: [],
    paint: [],
    glass: [],
    tail: [],
    head: [],
    wood: [],
    car: [[], [], [], []],
    cont: [[], [], [], []],
  };

  const mats = {
    ground: new THREE.MeshStandardMaterial({ ...M.makeGroundTextures(), roughness: 1, metalness: 0, envMapIntensity: 0.9 }),
    tile: new THREE.MeshStandardMaterial({ map: M.makeTileTex(), roughness: 0.85, metalness: 0 }),
    facade: facadeTex.map(
      (t) =>
        new THREE.MeshStandardMaterial({
          map: t.map,
          emissiveMap: t.emissiveMap,
          emissive: 0xffffff,
          emissiveIntensity: 1.4,
          roughnessMap: t.roughnessMap,
          roughness: 1,
          metalness: 0.05,
        })
    ),
    shop: new THREE.MeshStandardMaterial({
      ...M.makeShopTex(3),
      emissive: 0xffffff,
      emissiveIntensity: 1.7,
      roughness: 1,
      metalness: 0.05,
    }),
    dark: new THREE.MeshStandardMaterial({ map: M.makeRoofTex(), roughness: 0.9, metalness: 0.1 }),
    concrete: new THREE.MeshStandardMaterial({ color: 0x3b3e42, roughness: 0.9 }),
    brick: new THREE.MeshStandardMaterial({ map: M.makeBrickTex(), roughness: 0.95 }),
    steel: new THREE.MeshStandardMaterial({ color: 0x2c3138, roughness: 0.55, metalness: 0.7 }),
    paint: new THREE.MeshStandardMaterial({ color: 0x9aa0a6, roughness: 0.5, transparent: true, opacity: 0.7, depthWrite: false }),
    glass: new THREE.MeshStandardMaterial({ color: 0x0a0f16, roughness: 0.08, metalness: 0.6 }),
    tail: new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 0.06, 0.04) }),
    head: new THREE.MeshBasicMaterial({ color: new THREE.Color(0.25, 0.27, 0.3) }),
    wood: new THREE.MeshStandardMaterial({ color: 0x4a3524, roughness: 0.9 }),
    car: [0x23272e, 0x4a1512, 0x1b2f45, 0x5a5d60].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.3, metalness: 0.6 })),
    cont: [0x7a2a22, 0x1f4a6b, 0x2f5a3a, 0x8a7a2a].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.6, metalness: 0.35 })),
  };

  const box = (w, h, d, x, y, z, ry = 0) => {
    const g = new THREE.BoxGeometry(w, h, d);
    if (ry) g.rotateY(ry);
    g.translate(x, y + h / 2, z);
    return g;
  };
  const cyl = (rt, rb, h, x, y, z, seg = 8) => {
    const g = new THREE.CylinderGeometry(rt, rb, h, seg);
    g.translate(x, y + h / 2, z);
    return g;
  };
  const quad = (w, d, x, z, y = 0.025) => {
    const g = new THREE.PlaneGeometry(w, d);
    g.rotateX(-Math.PI / 2);
    g.translate(x, y, z);
    return g;
  };
  const scaledBox = (w, h, d, x, y, z, su, sv, ou = 0, ov = 0) => {
    const g = new THREE.BoxGeometry(w, h, d);
    const uv = g.attributes.uv;
    for (let f = 0; f < 6; f++) {
      const face = f * 4;
      if (f === 2 || f === 3) {
        for (let k = 0; k < 4; k++) uv.setXY(face + k, 0.012, 0.004);
        continue;
      }
      const width = f < 2 ? d : w;
      for (let k = 0; k < 4; k++) {
        const i = face + k;
        uv.setXY(i, (uv.getX(i) * width) / su + ou, (uv.getY(i) * h) / sv + ov);
      }
    }
    g.translate(x, y + h / 2, z);
    return g;
  };

  function addSign(text, color, x, y, z, face, width = 6, sub = '') {
    const t = M.makeNeon(text, color, sub);
    const mat = new THREE.MeshBasicMaterial({
      map: t,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    mat.color.setScalar(2.2);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(width, width / 4), mat);
    m.position.set(x, y, z);
    m.rotation.y = { s: 0, n: Math.PI, e: Math.PI / 2, w: -Math.PI / 2 }[face];
    scene.add(m);
    signs.push({ mesh: m, flicker: R() < 0.4 ? 0.5 + R() : 0, phase: R() * 10 });
  }

  function signOn(x, z, w, d, face, text, color, y = 5.1, width = 6, sub = '') {
    const off = 0.32;
    if (face === 's') addSign(text, color, x, y, z + d / 2 + off, 's', width, sub);
    else if (face === 'n') addSign(text, color, x, y, z - d / 2 - off, 'n', width, sub);
    else if (face === 'e') addSign(text, color, x + w / 2 + off, y, z, 'e', width, sub);
    else addSign(text, color, x - w / 2 - off, y, z, 'w', width, sub);
  }

  function shopBand(x, z, w, d) {
    const h = 3.7;
    const g = new THREE.BoxGeometry(w + 0.36, h, d + 0.36);
    const uv = g.attributes.uv;
    const ou = Math.floor(R() * 4) / 4;
    for (let f = 0; f < 6; f++) {
      const face = f * 4;
      if (f === 2 || f === 3) {
        for (let k = 0; k < 4; k++) uv.setXY(face + k, 0.002, 0.01);
        continue;
      }
      const width = f < 2 ? d : w;
      for (let k = 0; k < 4; k++) {
        const i = face + k;
        uv.setXY(i, (uv.getX(i) * width) / 16 + ou, uv.getY(i));
      }
    }
    g.translate(x, h / 2, z);
    B.shop.push(g);
  }

  function addBuilding(x, z, w, d, h, o = {}) {
    const v = o.variant ?? ((R() * 8) | 0);
    const ou = Math.floor(R() * 8) / 8;
    const ov = Math.floor(R() * 8) / 8;
    B.facade[v].push(scaledBox(w, h, d, x, 0, z, 26.4, 26.4, ou, ov));
    colliders.push(aabb(x, z, w, d, h));
    if (!o.bare) {
      const t = 0.4;
      const ph = 0.8;
      B.dark.push(
        box(w, ph, t, x, h, z - d / 2 + t / 2),
        box(w, ph, t, x, h, z + d / 2 - t / 2),
        box(t, ph, d - 2 * t, x - w / 2 + t / 2, h, z),
        box(t, ph, d - 2 * t, x + w / 2 - t / 2, h, z)
      );
      const n = 1 + ((R() * 3) | 0);
      for (let i = 0; i < n; i++) {
        const cw = 1 + R() * 2.2;
        const cd = 1 + R() * 2.2;
        const ch = 0.8 + R() * 1.4;
        B.dark.push(box(cw, ch, cd, x + (R() - 0.5) * (w - cw - 1.5), h, z + (R() - 0.5) * (d - cd - 1.5)));
      }
      if (R() < 0.35) {
        const ax = x + (R() - 0.5) * (w - 3);
        const az = z + (R() - 0.5) * (d - 3);
        const ah = 5 + R() * 4;
        B.steel.push(cyl(0.05, 0.07, ah, ax, h, az, 5));
        blinkers.push({ x: ax, y: h + ah + 0.2, z: az, big: false, group: R() < 0.5 ? 0 : 1 });
      }
    }
    if (!o.noShop && h > 5.5) shopBand(x, z, w, d);
  }

  function maybeSign(x, z, w, d, faces, chance = 0.55) {
    if (R() > chance) return;
    const face = faces[(R() * faces.length) | 0];
    const s = SIGN_POOL[(R() * SIGN_POOL.length) | 0];
    signOn(x, z, w, d, face, s[0], s[1], 5.1, 5.5 + R() * 1.5);
  }

  function addLamp(x, z, dx, dz, kind = 0) {
    B.steel.push(cyl(0.07, 0.1, 6.4, x, 0, z, 6));
    B.steel.push(box(Math.abs(dx) * 1.8 + 0.09, 0.09, Math.abs(dz) * 1.8 + 0.09, x + dx * 0.9, 6.35, z + dz * 0.9));
    const bx = x + dx * 1.7;
    const bz = z + dz * 1.7;
    B.dark.push(box(0.5, 0.14, 0.5, bx, 6.22, bz));
    lamps.push({ x: bx, y: 6.15, z: bz, on: R() > 0.12, flicker: R() < 0.1, kind, phase: R() * 20 });
    colliders.push(aabb(x, z, 0.3, 0.3, 6.4));
  }

  function addContainer(x, z, ry, level, ci, levels = 1) {
    const g = new THREE.BoxGeometry(6.1, 2.6, 2.44);
    g.rotateY(ry);
    g.translate(x, level * 2.6 + 1.3, z);
    B.cont[ci].push(g);
    if (level === 0) colliders.push(ry ? aabb(x, z, 2.44, 6.1, 2.6 * levels) : aabb(x, z, 6.1, 2.44, 2.6 * levels));
  }

  function addCar(x, z, alongX, ci) {
    const ry = alongX ? 0 : Math.PI / 2;
    const mk = (w, h, d, px, py, pz) => {
      const g = new THREE.BoxGeometry(w, h, d);
      g.translate(px, py + h / 2, pz);
      g.rotateY(ry);
      g.translate(x, 0, z);
      return g;
    };
    B.car[ci].push(mk(4.2, 0.62, 1.8, 0, 0.35, 0));
    B.glass.push(mk(2.3, 0.52, 1.62, -0.15, 0.97, 0));
    B.dark.push(mk(4.3, 0.2, 1.86, 0, 0.25, 0));
    B.tail.push(mk(0.08, 0.14, 0.4, -2.11, 0.68, 0.6), mk(0.08, 0.14, 0.4, -2.11, 0.68, -0.6));
    B.head.push(mk(0.08, 0.14, 0.4, 2.11, 0.65, 0.6), mk(0.08, 0.14, 0.4, 2.11, 0.65, -0.6));
    for (const wx of [-1.35, 1.35]) {
      for (const wz of [-0.86, 0.86]) {
        const g = new THREE.CylinderGeometry(0.34, 0.34, 0.24, 10);
        g.rotateX(Math.PI / 2);
        g.translate(wx, 0.34, wz);
        g.rotateY(ry);
        g.translate(x, 0, z);
        B.dark.push(g);
      }
    }
    colliders.push(alongX ? aabb(x, z, 4.3, 1.9, 1.5) : aabb(x, z, 1.9, 4.3, 1.5));
  }

  function fence(x0, z0, x1, z1, h = 2.6) {
    const w = Math.abs(x1 - x0) + 0.12;
    const d = Math.abs(z1 - z0) + 0.12;
    const cx = (x0 + x1) / 2;
    const cz = (z0 + z1) / 2;
    B.steel.push(box(w, h, d, cx, 0, cz));
    colliders.push(aabb(cx, cz, w + 0.3, d + 0.3, h));
  }

  function buildTower(x, z, H) {
    const b = 1.7;
    for (const [dx, dz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      B.steel.push(cyl(0.09, 0.13, H, x + dx * b, 0, z + dz * b, 5));
    }
    for (let y = 2; y < H; y += 4) {
      B.steel.push(box(2 * b, 0.08, 0.08, x, y, z - b), box(2 * b, 0.08, 0.08, x, y, z + b));
      B.steel.push(box(0.08, 0.08, 2 * b, x - b, y, z), box(0.08, 0.08, 2 * b, x + b, y, z));
      const ang = Math.atan2(2 * b, 4) * (((y / 4) | 0) % 2 ? 1 : -1);
      for (const s of [-1, 1]) {
        const g1 = new THREE.BoxGeometry(0.06, Math.hypot(2 * b, 4), 0.06);
        g1.rotateZ(ang);
        g1.translate(x, y + 2, z + s * b);
        B.steel.push(g1);
        const g2 = new THREE.BoxGeometry(0.06, Math.hypot(2 * b, 4), 0.06);
        g2.rotateZ(ang);
        g2.rotateY(Math.PI / 2);
        g2.translate(x + s * b, y + 2, z);
        B.steel.push(g2);
      }
    }
    B.steel.push(cyl(0.05, 0.1, 9, x, H, z, 5));
    blinkers.push({ x, y: H + 9.2, z, big: true, group: 0 });
    blinkers.push({ x: x - b, y: H * 0.55, z: z + b, big: false, group: 1 });
    blinkers.push({ x: x + b, y: H * 0.3, z: z - b, big: false, group: 0 });
    colliders.push(aabb(x, z, 2 * b + 0.5, 2 * b + 0.5, H));
  }

  function buildCrane(x, z) {
    for (const dx of [-5, 5]) {
      for (const dz of [-3, 3]) B.steel.push(box(0.6, 24, 0.6, x + dx, 0, z + dz));
    }
    B.steel.push(box(11, 0.8, 7, x, 24, z));
    B.steel.push(box(1.2, 1.2, 36, x, 25, z + 9));
    B.steel.push(box(0.5, 9, 0.5, x, 26, z - 2));
    B.dark.push(box(3, 2.6, 3, x, 21.4, z + 2));
    blinkers.push({ x, y: 26.8, z: z + 26, big: true, group: 1 });
    lamps.push({ x: x + 5.5, y: 23.6, z: z + 3, on: true, flicker: false, kind: 2, phase: 0 });
    colliders.push(aabb(x, z, 11, 7, 24));
  }

  // ---------- ground, water, quay ----------
  {
    const gt = mats.ground;
    for (const k of ['map', 'roughnessMap', 'normalMap']) gt[k].repeat.set(28, 28);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400).rotateX(-Math.PI / 2), gt);
    ground.receiveShadow = true;
    scene.add(ground);

    const water = new THREE.Mesh(new THREE.PlaneGeometry(1200, 700).rotateX(-Math.PI / 2), M.makeWaterMaterial(sky.moonDir, scene.fog));
    water.position.set(0, -1.1, 112 + 350);
    scene.add(water);

    const apron = new THREE.Mesh(new THREE.PlaneGeometry(196, 16).rotateX(-Math.PI / 2), mats.concrete);
    apron.position.set(0, 0.03, 104);
    apron.receiveShadow = true;
    scene.add(apron);
    B.concrete.push(box(34, 0.4, 0.6, -81.5, 0, 112.3), box(153, 0.4, 0.6, 21.5, 0, 112.3));
    colliders.push(aabb(-81.5, 113, 34, 1.4, 3), aabb(21.5, 113, 153, 1.4, 3));
    for (let x = -90; x <= 90; x += 12) {
      B.steel.push(cyl(0.22, 0.28, 0.7, x, 0.4, 111.6, 8));
      B.steel.push(cyl(0.3, 0.3, 0.12, x, 1.1, 111.6, 8));
    }
  }

  // ---------- streets ----------
  const LINES = [-90, -45, 0, 45, 90];
  for (let i = 0; i < 4; i++) {
    for (let j = 0; j < 4; j++) {
      const cx = -67.5 + i * 45;
      const cz = -67.5 + j * 45;
      const g = new THREE.PlaneGeometry(33, 33);
      g.rotateX(-Math.PI / 2);
      const uv = g.attributes.uv;
      for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * 8.25, uv.getY(k) * 8.25);
      g.translate(cx, 0.02, cz);
      B.concrete.push(g);
    }
  }
  for (const l of LINES) {
    for (let p = -92; p <= 92; p += 6) {
      if (LINES.some((c) => Math.abs(p - c) < 9)) continue;
      B.paint.push(quad(3, 0.16, p, l), quad(0.16, 3, l, p));
    }
  }
  for (const xi of LINES) {
    for (const zi of LINES) {
      for (let k = -5; k <= 5; k++) {
        B.paint.push(quad(3, 0.5, xi - 8.5, zi + k), quad(3, 0.5, xi + 8.5, zi + k));
        B.paint.push(quad(0.5, 3, xi + k, zi - 8.5), quad(0.5, 3, xi + k, zi + 8.5));
      }
    }
  }
  for (const l of LINES) {
    for (let p = -123.75; p <= 124; p += 22.5) {
      if (Math.abs(p) > 97) continue;
      const side = ((Math.round(p / 22.5) % 2) + 2) % 2 ? 1 : -1;
      addLamp(p, l + side * 6.7, 0, -side);
      addLamp(l + side * 6.7, p, -side, 0);
    }
  }

  // ---------- blocks ----------
  const fillQuad = (cx, cz, hmin, hmax, signChance = 0.55) => {
    for (const a of [-1, 1]) {
      for (const b of [-1, 1]) {
        const w = 13 + R() * 1.5;
        const d = 13 + R() * 1.5;
        const x = cx + a * 7.9;
        const z = cz + b * 7.9;
        addBuilding(x, z, w, d, hmin + R() * (hmax - hmin));
        const faces = [a < 0 ? 'w' : 'e', b < 0 ? 'n' : 's'];
        maybeSign(x, z, w, d, faces, signChance);
      }
    }
  };
  const fillRow = (cx, cz, hmin, hmax) => {
    for (let k = -1; k <= 1; k++) {
      const w = 9.3;
      const d = 26 + R() * 3;
      const x = cx + k * 10;
      addBuilding(x, cz, w, d, hmin + R() * (hmax - hmin));
      maybeSign(x, cz, w, d, ['n', 's'], 0.6);
    }
  };
  const fillYard = (cx, cz, hmin, hmax) => {
    addBuilding(cx, cz - 11.5, 30, 7, hmin + R() * (hmax - hmin));
    addBuilding(cx, cz + 11.5, 30, 7, hmin + R() * (hmax - hmin));
    addBuilding(cx - 11.5, cz, 7, 16, hmin + R() * (hmax - hmin));
    addBuilding(cx + 11.5, cz, 7, 16, hmin + R() * (hmax - hmin));
    maybeSign(cx, cz - 11.5, 30, 7, ['n'], 0.8);
    maybeSign(cx, cz + 11.5, 30, 7, ['s'], 0.8);
  };
  const fillBig = (cx, cz, name, color) => {
    const h = 10 + R() * 4;
    addBuilding(cx, cz, 27, 27, h);
    for (const f of ['n', 's', 'e', 'w']) signOn(cx, cz, 27, 27, f, name, color, 5.4, 7.5);
  };
  const fillPort = (cx, cz, withBuilding) => {
    if (withBuilding) {
      addBuilding(cx - 6, cz - 8, 17, 12, 6.5, { variant: 1 });
      signOn(cx - 6, cz - 8, 17, 12, 's', 'ПОРТ', '#ffb347', 5.2, 7);
    }
    for (let r = 0; r < 3; r++) {
      const z = cz + (withBuilding ? 3 : -9) + r * 5.4;
      for (let k = 0; k < 4; k++) {
        if (R() < 0.2) continue;
        const x = cx - 11 + k * 7.3 + (R() - 0.5) * 0.8;
        const levels = R() < 0.4 ? 2 : 1;
        for (let l = 0; l < levels; l++) addContainer(x, z, 0, l, (R() * 4) | 0, levels);
      }
    }
  };

  const fillErased = (cx, cz, hmin, hmax, night) => {
    for (const a of [-1, 1]) {
      for (const b of [-1, 1]) {
        const w = 13.6;
        const d = 13.6;
        const h = hmin + R() * (hmax - hmin);
        const u = { value: 0 };
        const mat = M.makeErasedMaterial(facadeTex[(R() * 8) | 0], u);
        const geo = new THREE.BoxGeometry(w, h, d);
        const uv = geo.attributes.uv;
        for (let f = 0; f < 6; f++) {
          for (let k = 0; k < 4; k++) {
            const i = f * 4 + k;
            uv.setXY(i, (uv.getX(i) * (f < 2 ? d : w)) / 26.4, (uv.getY(i) * h) / 26.4);
          }
        }
        geo.translate(cx + a * 7.9, h / 2, cz + b * 7.9);
        const mesh = new THREE.Mesh(geo, mat);
        scene.add(mesh);
        const col = aabb(cx + a * 7.9, cz + b * 7.9, w, d, h);
        colliders.push(col);
        erased.push({ u, full: (h + 6) / 46, night, mesh, collider: col, target: 0, phase: R() * 6 });
      }
    }
    const disc = new THREE.Mesh(new THREE.CircleGeometry(21, 48), M.makeVoidMaterial());
    disc.rotation.x = -Math.PI / 2;
    disc.position.set(cx, 0.06, cz);
    disc.visible = false;
    scene.add(disc);
    voidDiscs.push({ mesh: disc, night, x: cx, z: cz });
  };

  fillErased(-67.5, -67.5, 26, 40, 4);
  fillErased(22.5, -67.5, 9, 20, 2);
  fillQuad(-67.5, -22.5, 9, 22);
  fillBig(-22.5, -22.5, 'КИНО', '#ff4040');
  fillRow(22.5, -22.5, 7, 14);
  fillErased(67.5, -22.5, 9, 18, 4);
  fillRow(-67.5, 22.5, 7, 14);
  fillErased(-22.5, 22.5, 9, 20, 5);
  fillQuad(22.5, 22.5, 8, 18);
  fillBig(67.5, 22.5, 'ГАСТРОНОМ', '#ffb347');
  fillPort(-67.5, 67.5, true);
  fillPort(-22.5, 67.5, false);
  fillPort(67.5, 67.5, true);

  // ---------- radio station ----------
  const station = { x: -25, z: -64 };
  addBuilding(station.x, station.z, 22, 12, 7.6, { variant: 3, noShop: true });
  B.dark.push(box(5, 0.22, 2.6, station.x, 3.05, station.z + 7.3));
  B.concrete.push(box(5.4, 0.18, 1.8, station.x, 0, station.z + 6.9));
  B.wood.push(box(1.7, 2.5, 0.12, station.x, 0.18, station.z + 6.06));
  signOn(station.x, station.z, 22, 12, 's', 'РАДИО ПОМОРСК', '#59f3ff', 6.1, 11, '104.7 FM');
  lamps.push({ x: station.x, y: 2.9, z: station.z + 6.6, on: true, flicker: false, kind: 1, phase: 0 });
  buildTower(-10.5, -66, 48);
  addBuilding(-32.5, -77, 9, 8, 3.8, { variant: 6, noShop: true });
  B.wood.push(box(0.12, 2.3, 1.5, -27.96, 0, -77));
  fence(-37.5, -82.5, -13.5, -82.5);
  fence(-37.5, -82.5, -37.5, -70.3);
  fence(-13.5, -82.5, -13.5, -78.2);
  fence(-13.5, -74.3, -13.5, -70.3);

  // ---------- burning warehouse ----------
  const WH = { x: 22.5, z: 67.5, w: 28, d: 18, h: 9 };
  {
    const x0 = WH.x - WH.w / 2;
    const x1 = WH.x + WH.w / 2;
    const z0 = WH.z - WH.d / 2;
    const z1 = WH.z + WH.d / 2;
    const wall = (x, z, w, d) => {
      B.brick.push(scaledBox(w, WH.h, d, x, 0, z, 3, 3));
      colliders.push(aabb(x, z, w, d, WH.h));
    };
    wall(WH.x, z0, WH.w, 0.6);
    wall(WH.x, z1, WH.w, 0.6);
    wall(x1, WH.z, 0.6, WH.d);
    wall(x0, z0 + 3.25, 0.6, 6.5);
    wall(x0, z1 - 3.25, 0.6, 6.5);
    for (let x = x0 + 2; x < x1; x += 4.5) B.steel.push(box(0.3, 0.5, WH.d, x, WH.h, WH.z));
    B.dark.push(box(9, 0.2, WH.d, x1 - 4.5, WH.h + 0.5, WH.z));
    signOn(WH.x, z0, WH.w, 0.6, 'n', 'СКЛАД № 4', '#ffb347', 6.6, 9);
    for (const [cx, cz, s] of [[14, 74, 1.3], [20, 62, 1.0], [27, 70, 1.6], [33, 64, 1.0], [24, 75, 0.9], [30, 74.5, 0.8]]) {
      fires.push({ x: cx, y: 0, z: cz, scale: s });
    }
    for (const [cx, cz, n] of [[13, 62, 2], [18, 66, 1], [26, 63, 2], [33, 69, 2], [20, 73, 1], [29, 66.5, 1]]) {
      for (let k = 0; k < n; k++) {
        const ox = cx + (R() - 0.5) * 0.4;
        const oz = cz + (R() - 0.5) * 0.4;
        B.wood.push(box(1.5, 1.5, 1.5, ox, k * 1.5, oz));
      }
      colliders.push(aabb(cx, cz, 1.6, 1.6, n * 1.5));
    }
    for (const [cx, cz] of [[12, 54], [33, 54.5], [28, 52.5]]) {
      addContainer(cx, cz, 0, 0, (R() * 4) | 0);
    }
  }
  const doorMesh = new THREE.Mesh(new THREE.BoxGeometry(0.3, 5, 5), mats.steel.clone());
  doorMesh.position.set(WH.x - WH.w / 2, 2.5, WH.z);
  doorMesh.castShadow = true;
  scene.add(doorMesh);
  const warehouseDoor = { mesh: doorMesh, collider: aabb(WH.x - WH.w / 2, WH.z, 0.8, 5, 9), broken: false, vel: new THREE.Vector3() };

  // ---------- port ----------
  buildCrane(-30, 104);
  buildCrane(20, 104);
  buildCrane(70, 104);
  for (const [x, z] of [[-52, 101], [-44, 101], [44, 102], [52, 102], [86, 100]]) {
    addContainer(x, z, 0, 0, (R() * 4) | 0);
    if (R() < 0.5) addContainer(x, z, 0, 1, (R() * 4) | 0, 2);
  }
  lamps.push({ x: -80, y: 14, z: 100, on: true, flicker: false, kind: 2, phase: 0 });
  lamps.push({ x: 0, y: 14, z: 100, on: true, flicker: true, kind: 2, phase: 3 });
  lamps.push({ x: 88, y: 14, z: 100, on: true, flicker: false, kind: 2, phase: 0 });
  for (const x of [-80, 0, 88]) B.steel.push(cyl(0.1, 0.16, 14, x, 0, 100, 6));
  B.concrete.push(box(9, 1.3, 88, -60, -1.3, 156));
  colliders.push(aabb(-64.8, 156, 0.6, 90, 1.2), aabb(-55.2, 156, 0.6, 90, 1.2), aabb(-60, 200.3, 10, 0.6, 1.2), aabb(-60, 196, 5.6, 5.6, 30));
  const gates = {};
  const makeGate = (name, x, z, w, d, h) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mats.steel);
    mesh.position.set(x, h / 2, z);
    mesh.castShadow = true;
    scene.add(mesh);
    const collider = aabb(x, z, w + 0.3, d + 0.3, h);
    colliders.push(collider);
    gates[name] = { mesh, collider };
  };
  makeGate('lighthouse', -60, 112.6, 9, 0.15, 2.2);
  {
    const lh = new THREE.Group();
    lh.position.set(-60, 0, 196);
    const white = new THREE.MeshStandardMaterial({ color: 0xb9bcc0, roughness: 0.8 });
    const red = new THREE.MeshStandardMaterial({ color: 0x7a1c16, roughness: 0.8 });
    const body = new THREE.Mesh(new THREE.CylinderGeometry(1.9, 2.7, 26, 16), white);
    body.position.y = 13;
    lh.add(body);
    for (const y of [5, 14, 22]) {
      const band = new THREE.Mesh(new THREE.CylinderGeometry(2.75 - y * 0.03, 2.8 - y * 0.03, 2.4, 16), red);
      band.position.y = y;
      lh.add(band);
    }
    const room = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.5, 2.4, 12), new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 3.2, 3.6) }));
    room.position.y = 27.2;
    lh.add(room);
    const cap = new THREE.Mesh(new THREE.ConeGeometry(1.9, 1.8, 12), red);
    cap.position.y = 29.3;
    lh.add(cap);
    const beam = new THREE.Group();
    beam.position.y = 27.2;
    const bg = new THREE.ConeGeometry(11, 260, 24, 1, true);
    bg.translate(0, -130, 0);
    bg.rotateZ(Math.PI / 2);
    const bm = M.makeConeMaterial(0xdfeeff, 0.5);
    const b1 = new THREE.Mesh(bg, bm);
    const b2 = new THREE.Mesh(bg, bm);
    b2.rotation.y = Math.PI;
    beam.add(b1, b2);
    lh.add(beam);
    scene.add(lh);
    buildCity.lighthouse = beam;
  }
  {
    const hull = new THREE.Group();
    hull.position.set(45, -0.3, 121);
    const hullMat = new THREE.MeshStandardMaterial({ color: 0x18283a, roughness: 0.6 });
    const hb = new THREE.Mesh(new THREE.BoxGeometry(17, 2.4, 4.6), hullMat);
    hb.position.y = 0.6;
    hull.add(hb);
    const cab = new THREE.Mesh(new THREE.BoxGeometry(5, 2.6, 3.4), new THREE.MeshStandardMaterial({ color: 0x8f9499, roughness: 0.7 }));
    cab.position.set(-3, 3.1, 0);
    hull.add(cab);
    const win = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.8, 3.5), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.8, 1.2, 0.5) }));
    win.position.set(-3, 3.5, 0);
    hull.add(win);
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 6, 6), mats.steel);
    mast.position.set(3, 4.8, 0);
    hull.add(mast);
    const ml = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 0.2, 0.1) }));
    ml.position.set(3, 7.9, 0);
    hull.add(ml);
    scene.add(hull);
    buildCity.boat = hull;
  }

  // ---------- backdrop + perimeter ----------
  for (let x = -150; x <= 150; x += 22) {
    if (Math.abs(x) > 30) {
      addBuilding(x, -110, 16 + R() * 4, 14, 10 + R() * 22, { bare: true, noShop: true });
      addBuilding(x + 10, -132, 18 + R() * 4, 16, 14 + R() * 26, { bare: true, noShop: true });
    }
  }
  for (let z = -90; z <= 60; z += 22) {
    for (const s of [-1, 1]) {
      addBuilding(s * 112, z, 16, 16 + R() * 4, 9 + R() * 22, { bare: true, noShop: true });
      addBuilding(s * 136, z + 10, 18, 18, 12 + R() * 28, { bare: true, noShop: true });
    }
  }
  B.concrete.push(box(92, 2.4, 0.3, -52, 0, -97.6), box(92, 2.4, 0.3, 52, 0, -97.6), box(0.3, 2.4, 194, -97.6, 0, -0.6), box(0.3, 2.4, 194, 97.6, 0, -0.6));
  colliders.push(aabb(-52.5, -99, 93, 3, 40), aabb(52.5, -99, 93, 3, 40), aabb(-99, 8, 3, 214, 40), aabb(99, 8, 3, 214, 40));
  makeGate('north', 0, -97.6, 12, 0.3, 2.4);

  // ---------- NII "Zerkalo" ----------
  {
    const wall = (x, z, w, d) => {
      B.concrete.push(box(w, 3, d, x, 0, z));
      colliders.push(aabb(x, z, w, d, 3));
    };
    wall(0, -172, 56, 0.6);
    wall(-28, -150, 0.6, 44);
    wall(28, -150, 0.6, 44);
    wall(-16.5, -128, 23, 0.6);
    wall(16.5, -128, 23, 0.6);
    addBuilding(0, -163, 30, 12, 7.5, { variant: 5, noShop: true });
    signOn(0, -163, 30, 12, 's', 'НИИ «ЗЕРКАЛО»', '#ff3b4f', 6.2, 12, 'архив · 1994');
    addBuilding(-20, -148, 8, 18, 5, { variant: 2, noShop: true });
    addBuilding(20, -148, 8, 18, 5, { variant: 2, noShop: true });
    B.dark.push(box(1.6, 1.3, 0.8, 0, 0, -150));
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.7), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.3, 1.6, 1.8) }));
    scr.position.set(0, 1.0, -149.59);
    scene.add(scr);
    colliders.push(aabb(0, -150, 1.6, 0.8, 1.3));
    for (const [x, z] of [[-10, -138], [10, -138], [-10, -158], [10, -158]]) {
      B.steel.push(cyl(0.07, 0.1, 6.4, x, 0, z, 6));
      lamps.push({ x, y: 6.15, z, on: true, flicker: R() < 0.3, kind: 1, phase: R() * 20 });
    }
    for (const z of [-106, -120]) {
      B.steel.push(cyl(0.07, 0.1, 6.4, 6.7, 0, z, 6));
      lamps.push({ x: 5, y: 6.15, z, on: true, flicker: false, kind: 0, phase: 0 });
    }
    for (const [x, z] of [[-12, -155], [12, -155], [-8, -134], [8, -134]]) {
      B.wood.push(box(1.5, 1.5, 1.5, x, 0, z));
      colliders.push(aabb(x, z, 1.6, 1.6, 1.5));
    }
  }

  // ---------- cars ----------
  const carSpots = [
    [-80, 4.6, true], [-30, -4.6, true], [12, 4.6, true], [62, -4.6, true], [30, 49.6, true],
    [-4.6, -62, false], [4.6, -20, false], [-49.6, 20, false], [49.6, -30, false], [85.4, 30, false],
    [-85.4, -30, false], [-60, 40.4, true], [-20, 85.4, true], [70, 94.6, true], [4.6, 62, false],
  ];
  carSpots.forEach((c, i) => addCar(c[0], c[1], c[2], i % 4));

  // ---------- radios ----------
  function addRadio(x, z, ry, name) {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.rotation.y = ry;
    const crate = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.7, 0.7), mats.wood);
    crate.position.y = 0.35;
    crate.castShadow = true;
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.42, 0.26), new THREE.MeshStandardMaterial({ color: 0x5a3a22, roughness: 0.6 }));
    body.position.y = 0.91;
    const dial = new THREE.Mesh(new THREE.CircleGeometry(0.1, 16), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.25, 0.14, 0.03) }));
    dial.position.set(-0.18, 0.93, 0.131);
    const grille = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.26), new THREE.MeshStandardMaterial({ color: 0x1c140d, roughness: 1 }));
    grille.position.set(0.14, 0.91, 0.131);
    const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.012, 1.1, 5), mats.steel);
    ant.position.set(0.3, 1.65, -0.05);
    const glow = new THREE.PointLight(0xffb060, 0, 9, 2);
    glow.position.set(0, 1.4, 0.5);
    g.add(crate, body, dial, grille, ant, glow);
    scene.add(g);
    colliders.push(aabb(x, z, 1.0, 0.8, 1.2));
    radios.push({ pos: new THREE.Vector3(x, 0, z), name, group: g, dial: dial.material, glow, active: false, on: 0 });
  }
  addRadio(-12, -50.2, 0, 'Радиоточка у станции');
  addRadio(38, -7, -Math.PI / 2, 'Киоск «24 часа»');
  addRadio(-52.5, 37.5, Math.PI / 2, 'Бар «Прилив»');
  addRadio(-6, 101, Math.PI, 'Пост порта');

  // ---------- jammers ----------
  const jammers = [];
  const makeJammer = (x, z) => {
    const j = { pos: new THREE.Vector3(x, 0, z), active: true, hits: 0, mesh: null, ring: null, field: null, radius: 13 };
    const g = new THREE.Group();
    g.position.copy(j.pos);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.12, 3.4, 8), mats.steel);
    pole.position.y = 1.7;
    const dev = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.9, 0.7), mats.dark);
    dev.position.y = 3.7;
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 0.15, 0.1) }));
    lamp.position.y = 4.4;
    const ringGeo = new THREE.RingGeometry(12.6, 13, 64);
    ringGeo.rotateX(-Math.PI / 2);
    const ring = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 0.08, 0.05), transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false }));
    ring.position.y = 0.07;
    const fieldGeo = new THREE.CylinderGeometry(13, 13, 3.2, 48, 1, true);
    const field = new THREE.Mesh(fieldGeo, M.makeConeMaterial(0xff2a1a, 0.25));
    field.position.y = 1.6;
    field.material.side = THREE.DoubleSide;
    g.add(pole, dev, lamp, ring, field);
    scene.add(g);
    j.mesh = lamp;
    j.ring = ring;
    j.field = field;
    colliders.push(aabb(x, z, 0.5, 0.5, 4));
    jammers.push(j);
    return j;
  };
  const jammer = makeJammer(-20, -77);
  makeJammer(-12, -144);
  makeJammer(12, -144);

  // ---------- street furniture, trees, tram, bus ----------
  const tram = { x: -60, dir: 1, wait: 0, last: -999, group: null, off: false, stops: [] };
  const ANT = [[7.2, -52.2], [52.2, 7.2], [-52.2, 51.8]];
  const amberPts = [];
  const search = [];
  {
    for (const dz of [-0.72, 0.72]) B.steel.push(box(176, 0.03, 0.08, 0, 0, dz));
    for (let x = -88; x <= 88; x += 22) {
      B.steel.push(cyl(0.06, 0.08, 5.2, x, 0, -5.7, 6));
      B.steel.push(box(0.06, 0.06, 5.7, x, 5.1, -2.85));
    }
    B.steel.push(box(176, 0.03, 0.03, 0, 5.05, 0));
    const names = ['Вокзал', 'Кино', '24 часа', 'Порт'];
    [-67.5, -22.5, 22.5, 67.5].forEach((x, i) => {
      const z = 5.2;
      B.dark.push(box(4, 0.12, 1.7, x, 2.3, z + 0.4));
      B.steel.push(box(0.08, 2.3, 0.08, x - 1.9, 0, z + 1.15), box(0.08, 2.3, 0.08, x + 1.9, 0, z + 1.15));
      B.glass.push(box(3.8, 1.6, 0.05, x, 0.5, z + 1.2));
      B.wood.push(box(2.6, 0.08, 0.4, x, 0.45, z + 0.95));
      colliders.push(aabb(x, z + 1.2, 4, 0.3, 2.4));
      addSign('ТРАМВАЙ', '#59f3ff', x, 2.85, z - 0.5, 'n', 2.6);
      tram.stops.push({ pos: new THREE.Vector3(x, 0, z - 1.2), name: names[i] });
    });
    for (const [x, z] of ANT) {
      B.steel.push(cyl(0.04, 0.06, 4.6, x, 0, z, 5));
      B.steel.push(box(1.4, 0.04, 0.04, x, 4.2, z), box(0.04, 0.04, 1.4, x, 3.7, z));
      colliders.push(aabb(x, z, 0.25, 0.25, 4.6));
      blinkers.push({ x, y: 4.75, z, big: false, group: 1 });
    }
    const tg = new THREE.Group();
    const bodyMat = new THREE.MeshStandardMaterial({ color: 0x7a1c16, roughness: 0.5, metalness: 0.3 });
    const winMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 1.3, 0.8) });
    const b1 = new THREE.Mesh(new THREE.BoxGeometry(11, 2.4, 2.3), bodyMat);
    b1.position.y = 1.75;
    b1.castShadow = true;
    tg.add(b1);
    const w1 = new THREE.Mesh(new THREE.BoxGeometry(10.4, 0.9, 2.34), winMat);
    w1.position.y = 2.1;
    tg.add(w1);
    const rf = new THREE.Mesh(new THREE.BoxGeometry(11.2, 0.2, 2.4), mats.dark);
    rf.position.y = 3.05;
    tg.add(rf);
    const pt = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.9, 0.08), mats.steel);
    pt.position.y = 4.1;
    tg.add(pt);
    const hd = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 3.6, 2.6) }));
    hd.position.set(5.6, 1.1, 0);
    tg.add(hd);
    tg.position.set(tram.x, 0, 0);
    scene.add(tg);
    tram.group = tg;

    for (const xi of LINES) {
      for (const zi of LINES) {
        for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
          const x = xi + sx * 6.35;
          const z = zi + sz * 6.35;
          B.steel.push(cyl(0.06, 0.08, 3.4, x, 0, z, 6));
          B.dark.push(box(0.3, 0.7, 0.3, x, 3.3, z));
          amberPts.push([x, 3.65, z]);
          colliders.push(aabb(x, z, 0.3, 0.3, 3.4));
        }
      }
    }
    for (const [x, z] of [[-30, -6.9], [30, -6.9], [-52, 6.9], [52, 6.9], [0, -6.9], [0, 6.9], [-75, -6.9], [75, 6.9]]) {
      B.wood.push(box(1.8, 0.07, 0.45, x, 0.42, z), box(1.8, 0.4, 0.06, x, 0.6, z + (z > 0 ? 0.22 : -0.22)));
      B.steel.push(box(0.07, 0.42, 0.4, x - 0.8, 0, z), box(0.07, 0.42, 0.4, x + 0.8, 0, z));
      colliders.push(aabb(x, z, 1.9, 0.5, 0.9));
      B.dark.push(cyl(0.2, 0.17, 0.7, x + 1.6, 0, z, 8));
      colliders.push(aabb(x + 1.6, z, 0.45, 0.45, 0.7));
    }
    B.car[1].push(box(10, 2.6, 2.5, -92, 0.45, -3.2));
    B.glass.push(box(9.2, 0.9, 2.54, -92, 1.7, -3.2));
    B.dark.push(box(10.2, 0.4, 2.6, -92, 0.2, -3.2));
    for (const wx of [-3.4, 3.4]) {
      for (const wz of [-1.2, 1.2]) {
        const g = new THREE.CylinderGeometry(0.45, 0.45, 0.3, 10);
        g.rotateX(Math.PI / 2);
        g.translate(-92 + wx, 0.45, -3.2 + wz);
        B.dark.push(g);
      }
    }
    colliders.push(aabb(-92, -3.2, 10.2, 2.6, 3));
    addSign('АВТОВОКЗАЛ', '#ffb347', -94.5, 3.4, 4.2, 'e', 5);
    B.dark.push(box(0.12, 3.2, 0.12, -94.5, 0, 5.5), box(0.12, 3.2, 0.12, -94.5, 0, 2.9));
    colliders.push(aabb(-94.5, 4.2, 0.3, 2.8, 3.2));
    for (const [x, z] of [[-45, 107], [60, 107]]) {
      B.steel.push(cyl(0.12, 0.18, 7, x, 0, z, 6));
      const bg = new THREE.ConeGeometry(7, 170, 20, 1, true);
      bg.translate(0, -85, 0);
      bg.rotateZ(Math.PI / 2);
      const beam = new THREE.Mesh(bg, M.makeConeMaterial(0xcfe0ff, 0.35));
      beam.rotation.z = 0.5;
      beam.visible = false;
      const pivot = new THREE.Group();
      pivot.position.set(x, 7.2, z);
      pivot.add(beam);
      scene.add(pivot);
      search.push({ pivot, beam });
    }
  }

  const treeSpots = [];
  for (let x = -90; x <= 90; x += 9) {
    if (Math.abs(x + 60) > 7 && ![-30, 20, 70].some((c) => Math.abs(x - c) < 6)) treeSpots.push([x, 97.5]);
  }
  for (const xi of LINES) {
    for (const zi of LINES) {
      for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        const x = xi + sx * 7.0;
        const z = zi + sz * 7.0;
        if (radios.some((r) => Math.hypot(r.pos.x - x, r.pos.z - z) < 3.5)) continue;
        if (ANT.some(([ax, az]) => Math.hypot(ax - x, az - z) < 2.6)) continue;
        treeSpots.push([x, z]);
      }
    }
  }
  treeSpots.push([-18, -55], [-32, -55], [45, -52.6], [-45, 52.6], [88, -52.6], [-88, 52.6]);
  {
    const trunkGeo = new THREE.CylinderGeometry(0.12, 0.18, 2.6, 6);
    trunkGeo.translate(0, 1.3, 0);
    const leafGeo = new THREE.IcosahedronGeometry(1.5, 1);
    leafGeo.translate(0, 3.4, 0);
    const trunks = new THREE.InstancedMesh(trunkGeo, new THREE.MeshStandardMaterial({ color: 0x2a2018, roughness: 0.9 }), treeSpots.length);
    const leaves = new THREE.InstancedMesh(leafGeo, new THREE.MeshStandardMaterial({ color: 0x16301c, roughness: 0.9, flatShading: true }), treeSpots.length);
    const tm = new THREE.Matrix4();
    treeSpots.forEach(([x, z], i) => {
      const sc = 0.8 + R() * 0.6;
      tm.makeScale(sc, sc * (0.9 + R() * 0.4), sc);
      tm.setPosition(x, 0, z);
      trunks.setMatrixAt(i, tm);
      leaves.setMatrixAt(i, tm);
      colliders.push(aabb(x, z, 0.4, 0.4, 3));
    });
    leaves.castShadow = true;
    trunks.frustumCulled = false;
    leaves.frustumCulled = false;
    scene.add(trunks, leaves);
  }

  // ---------- flush merged meshes ----------
  const flush = (bucket, material, cast = true, receive = true) => {
    if (!bucket.length) return null;
    const g = mergeGeometries(bucket, false);
    if (!g) return null;
    const m = new THREE.Mesh(g, material);
    m.castShadow = cast;
    m.receiveShadow = receive;
    scene.add(m);
    return m;
  };
  B.facade.forEach((b, i) => flush(b, mats.facade[i]));
  flush(B.shop, mats.shop);
  flush(B.dark, mats.dark);
  flush(B.concrete, mats.concrete, false, true);
  flush(B.brick, mats.brick);
  flush(B.steel, mats.steel);
  flush(B.paint, mats.paint, false, false);
  flush(B.glass, mats.glass);
  flush(B.tail, mats.tail, false, false);
  flush(B.head, mats.head, false, false);
  flush(B.wood, mats.wood);
  B.car.forEach((b, i) => flush(b, mats.car[i]));
  B.cont.forEach((b, i) => flush(b, mats.cont[i]));

  // ---------- lamps: instanced visuals + light pool ----------
  const n = lamps.length;
  const bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.17, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffffff }), n);
  const cones = new THREE.InstancedMesh(new THREE.ConeGeometry(3.4, 6.1, 24, 1, true), M.makeConeMaterial(0xffffff, 0.32), n);
  const glows = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ map: M.makeGlowTex(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }),
    n
  );
  const m4 = new THREE.Matrix4();
  const col = new THREE.Color();
  const lampCol = (l) => {
    const k = LAMP_KINDS[l.kind];
    const c = new THREE.Color(k.color);
    let on = l.on && !l.forcedOff ? 1 : 0;
    if (on && l.flicker) {
      const s = Math.sin(FX.time.value * 23 + l.phase) * Math.sin(FX.time.value * 7.1 + l.phase * 1.7);
      on = s > 0.2 ? 1 : 0.08;
    }
    return { c, on, k };
  };
  const paintLamps = () => {
    lamps.forEach((l, i) => {
      const { c, on, k } = lampCol(l);
      const big = l.kind === 2 ? 2.4 : 1;
      m4.makeTranslation(l.x, l.y, l.z);
      bulbs.setMatrixAt(i, m4);
      bulbs.setColorAt(i, col.copy(c).multiplyScalar(on * k.bulb));
      m4.makeTranslation(l.x, l.y - 3.05 * big, l.z);
      cones.setMatrixAt(i, m4);
      cones.setColorAt(i, col.copy(c).multiplyScalar(on * k.cone * 0.3));
      m4.makeScale(9 * big, 1, 9 * big);
      m4.setPosition(l.x, 0.07, l.z);
      glows.setMatrixAt(i, m4);
      glows.setColorAt(i, col.copy(c).multiplyScalar(on * 0.14));
    });
    bulbs.instanceMatrix.needsUpdate = true;
    cones.instanceMatrix.needsUpdate = true;
    glows.instanceMatrix.needsUpdate = true;
    bulbs.instanceColor.needsUpdate = true;
    cones.instanceColor.needsUpdate = true;
    glows.instanceColor.needsUpdate = true;
  };
  paintLamps();
  let lampsDirty = false;
  bulbs.frustumCulled = false;
  cones.frustumCulled = false;
  glows.frustumCulled = false;
  scene.add(bulbs, cones, glows);

  const pool = [];
  for (let i = 0; i < 6; i++) {
    const pl = new THREE.PointLight(0xffa64d, 0, 26, 2);
    scene.add(pl);
    pool.push(pl);
  }
  let poolT = 0;

  // ---------- blinkers ----------
  const blinkMats = [0, 1].map(() => new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 0.1, 0.08) }));
  const blinkGeo = new THREE.SphereGeometry(0.2, 8, 6);
  const amberMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 1.6, 0.2) });
  const amber = new THREE.InstancedMesh(new THREE.SphereGeometry(0.12, 8, 6), amberMat, amberPts.length);
  amberPts.forEach(([x, y, z], i) => {
    m4.makeTranslation(x, y, z);
    amber.setMatrixAt(i, m4);
  });
  amber.frustumCulled = false;
  scene.add(amber);
  for (const b of blinkers) {
    const m = new THREE.Mesh(blinkGeo, blinkMats[b.group]);
    m.position.set(b.x, b.y, b.z);
    if (b.big) m.scale.setScalar(1.9);
    scene.add(m);
  }

  const points = {
    spawn: new THREE.Vector3(-25, 0, -50.5),
    marta: new THREE.Vector3(-25, 0, -55.8),
    stationDoor: new THREE.Vector3(-25, 0, -57.3),
    archiveDoor: new THREE.Vector3(-27.2, 0, -77),
    warehouseDoor: new THREE.Vector3(WH.x - WH.w / 2 - 1.5, 0, WH.z),
    worker1: new THREE.Vector3(17, 0, 71),
    worker2: new THREE.Vector3(30, 0, 63),
    boss: new THREE.Vector3(22.5, 0, 54),
    voidCenter: new THREE.Vector3(VP.x, 0, VP.z),
    lighthouseGate: new THREE.Vector3(-60, 0, 110.5),
    guardPath: [new THREE.Vector3(-24, 0, -79.5), new THREE.Vector3(-16.5, 0, -79.5), new THREE.Vector3(-16.5, 0, -73.5), new THREE.Vector3(-24, 0, -73.5)],
    niiGate: new THREE.Vector3(0, 0, -124),
    niiTerminal: new THREE.Vector3(0, 0, -148.6),
    lighthouseDoor: new THREE.Vector3(-60, 0, 192.6),
    lighthouseArena: new THREE.Vector3(-60, 0, 172),
    tonya: new THREE.Vector3(41, 0, -7.5),
    ignat: new THREE.Vector3(-49, 0, 40),
    elena: new THREE.Vector3(-67.5, 0, -22.5),
    stationYard: new THREE.Vector3(-25, 0, -52),
    busStop: new THREE.Vector3(-89.5, 0, 0.6),
    busDriver: new THREE.Vector3(-88, 0, -0.9),
    ferry: new THREE.Vector3(52, 0, 108),
    dog: new THREE.Vector3(-58, 0, 41),
    antennas: ANT.map(([x, z]) => new THREE.Vector3(x, 0, z)),
    pier: new THREE.Vector3(-60, 0, 160),
    niiPathA: [new THREE.Vector3(-14, 0, -136), new THREE.Vector3(14, 0, -136), new THREE.Vector3(14, 0, -160), new THREE.Vector3(-14, 0, -160)],
    niiPathB: [new THREE.Vector3(-8, 0, -142), new THREE.Vector3(-8, 0, -156), new THREE.Vector3(8, 0, -156), new THREE.Vector3(8, 0, -142)],
  };

  function update(dt, t, p) {
    for (const s of signs) {
      let k = 1;
      if (s.flicker) {
        const nn = Math.sin(t * 31 + s.phase) * Math.sin(t * 17.3 + s.phase * 2);
        k = nn > 0.55 ? 0.25 : 1;
        if (Math.sin(t * 0.7 + s.phase) < -0.92) k = 0.08;
      }
      s.mesh.material.color.setScalar(2.2 * k);
    }
    blinkMats.forEach((m, i) => {
      const ph = (t * 0.7 + i * 0.5) % 1;
      m.color.setRGB(ph < 0.12 ? 4 : 0.25, ph < 0.12 ? 0.1 : 0.01, ph < 0.12 ? 0.08 : 0.01);
    });
    if (lampsDirty) {
      paintLamps();
      lampsDirty = false;
    }
    let dirty = false;
    lamps.forEach((l, i) => {
      if (!l.flicker || l.forcedOff) return;
      const { c, on, k } = lampCol(l);
      bulbs.setColorAt(i, col.copy(c).multiplyScalar(on * k.bulb));
      cones.setColorAt(i, col.copy(c).multiplyScalar(on * k.cone * 0.3));
      glows.setColorAt(i, col.copy(c).multiplyScalar(on * 0.14));
      dirty = true;
    });
    if (dirty) {
      bulbs.instanceColor.needsUpdate = true;
      cones.instanceColor.needsUpdate = true;
      glows.instanceColor.needsUpdate = true;
    }
    poolT -= dt;
    if (poolT <= 0) {
      poolT = 0.2;
      const near = [];
      for (const l of lamps) {
        if (!l.on || l.forcedOff) continue;
        const d = Math.hypot(l.x - p.x, l.z - p.z);
        if (d < 46) near.push([d, l]);
      }
      near.sort((a, b) => a[0] - b[0]);
      for (let i = 0; i < pool.length; i++) {
        const pl = pool[i];
        if (i < near.length) {
          const [d, l] = near[i];
          const k = LAMP_KINDS[l.kind];
          pl.position.set(l.x, l.y - 0.3, l.z);
          pl.color.setHex(k.color);
          pl.distance = k.dist;
          pl.userData.base = k.power * (l.flicker ? 0.8 : 1);
          pl.userData.fade = Math.max(0, Math.min(1, (46 - d) / 14));
          pl.userData.lamp = l;
        } else {
          pl.userData.base = 0;
          pl.intensity = 0;
          pl.userData.lamp = null;
        }
      }
    }
    for (const pl of pool) {
      if (!pl.userData.lamp) continue;
      const l = pl.userData.lamp;
      let on = 1;
      if (l.flicker && !l.forcedOff) {
        const s = Math.sin(t * 23 + l.phase) * Math.sin(t * 7.1 + l.phase * 1.7);
        on = s > 0.2 ? 1 : 0.1;
      }
      pl.intensity = pl.userData.base * pl.userData.fade * on;
    }
    if (buildCity.lighthouse) buildCity.lighthouse.rotation.y = t * 0.45;
    search.forEach((sr, i) => {
      sr.pivot.rotation.y = t * (0.22 + i * 0.07) + i * 2;
    });
    const aOn = (t * 0.8) % 1 < 0.5;
    amberMat.color.setRGB(aOn ? 3 : 0.2, aOn ? 1.6 : 0.1, aOn ? 0.2 : 0.02);
    if (!tram.off) {
      if (tram.wait > 0) {
        tram.wait -= dt;
      } else {
        const ahead = tram.x + tram.dir * 7;
        const blocked = Math.abs(p.z) < 2.4 && Math.abs(p.x - ahead) < 7;
        if (!blocked) tram.x += tram.dir * 6.5 * dt;
        for (const st of tram.stops) {
          if (Math.abs(tram.x - st.pos.x) < 0.35 && Math.abs(tram.last - st.pos.x) > 1) {
            tram.wait = 5;
            tram.last = st.pos.x;
          }
        }
        if (tram.x > 84) {
          tram.dir = -1;
          tram.wait = 4;
        } else if (tram.x < -84) {
          tram.dir = 1;
          tram.wait = 4;
        }
      }
      tram.group.position.x = tram.x;
      tram.group.rotation.y = tram.dir > 0 ? 0 : Math.PI;
    }
    if (buildCity.boat) {
      buildCity.boat.position.y = -0.3 + Math.sin(t * 0.6) * 0.08;
      buildCity.boat.rotation.z = Math.sin(t * 0.45) * 0.015;
    }
    for (const e of erased) {
      e.u.value += (e.target - e.u.value) * Math.min(1, dt * 0.6);
      if (e.u.value > 0.02) e.u.value += Math.sin(t * 0.35 + e.phase) * 0.004;
    }
    for (const r of radios) {
      r.on += ((r.active ? 1 : 0) - r.on) * Math.min(1, dt * 3);
      const pulse = 0.75 + 0.25 * Math.sin(t * 2.2 + r.pos.x);
      r.dial.color.setRGB(0.25 + r.on * 4 * pulse, 0.14 + r.on * 2.3 * pulse, 0.03 + r.on * 0.5 * pulse);
      r.glow.intensity = r.on * 26 * pulse;
    }
    for (const j of jammers) {
      if (!j.active) continue;
      j.mesh.scale.setScalar(1 + 0.2 * Math.sin(t * 9));
      j.ring.material.opacity = 0.55 + 0.3 * Math.sin(t * 4);
      j.field.material.uniforms.uPower.value = 0.2 + 0.08 * Math.sin(t * 4);
    }
  }

  function setNight(n, mirror) {
    for (const e of erased) {
      e.target = mirror || n >= e.night ? e.full : 0;
      e.collider.off = mirror && n >= e.night;
    }
    for (const v of voidDiscs) v.mesh.visible = mirror || n >= v.night;
    tram.off = n >= 4 || mirror;
    tram.group.visible = !tram.off;
    for (const sr of search) sr.beam.visible = n >= 3 && !mirror;
    gates.lighthouse.collider.off = n >= 2;
    gates.lighthouse.mesh.visible = n < 2;
    gates.north.collider.off = n >= 2;
    gates.north.mesh.visible = n < 2;
    lamps.forEach((l, i) => {
      l.forcedOff = mirror || (n >= 4 && i % 2 === 1) || (n === 3 && i % 3 === 0);
    });
    lampsDirty = true;
  }

  return { colliders, lamps, radios, fires, points, erased, voidDiscs, gates, jammers, warehouseDoor, jammer, mats, update, setNight, WH, VP, tram, search };
}
