import * as THREE from 'three';
import { FX } from '../gfx/renderer.js';
import { makeGlowTex, makeConeMaterial } from '../gfx/materials.js';

const RISER_VS = /* glsl */ `
  attribute vec3 aOrigin;
  attribute vec4 aSeed;
  uniform float uTime, uScale, uHeight, uSize0, uSize1, uSway, uRate;
  varying float vT;
  void main() {
    float t = fract(uTime * uRate * (0.7 + aSeed.x * 0.6) + aSeed.y);
    vT = t;
    vec3 p = aOrigin;
    p.y += uHeight * aSeed.w * t;
    float k = uSway * aSeed.w * (0.3 + t);
    p.x += (sin(aSeed.x * 40.0 + uTime * 2.0 + t * 5.0) * 0.35 + (aSeed.y - 0.5) * 0.9) * k;
    p.z += (cos(aSeed.z * 40.0 + uTime * 1.7 + t * 4.0) * 0.35 + (aSeed.x - 0.5) * 0.9) * k;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_PointSize = mix(uSize0, uSize1, t) * aSeed.w * uScale / -mv.z;
    gl_Position = projectionMatrix * mv;
  }`;
const RISER_FS = /* glsl */ `
  precision highp float;
  uniform vec3 uC0, uC1, uC2;
  uniform float uAlpha;
  varying float vT;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    float a = smoothstep(0.5, 0.0, d);
    vec3 col = mix(uC0, uC1, smoothstep(0.0, 0.45, vT));
    col = mix(col, uC2, smoothstep(0.45, 1.0, vT));
    gl_FragColor = vec4(col * a * uAlpha * (1.0 - vT * vT), 1.0);
  }`;

export class Fx {
  constructor(gfx) {
    this.gfx = gfx;
    this.scene = gfx.scene;
    this.scaleMats = [];
    this.initParticles();
    this.initRain();
    this.initFire();
    this.initVoid();
    this.initRings();
    this.initBolts();
    this.initBeam();
    this.initBeacons();
    this.initRipples();
    this.setScale();
  }

  setScale() {
    const h = this.gfx.renderer.domElement.height;
    const s = h / (2 * Math.tan((this.gfx.camera.fov * Math.PI) / 360));
    for (const m of this.scaleMats) m.uniforms.uScale.value = s;
  }

  // ---------- cpu particles ----------
  initParticles() {
    const N = (this.pN = 1000);
    this.pPos = new Float32Array(N * 3);
    this.pVel = new Float32Array(N * 3);
    this.pCol = new Float32Array(N * 3);
    this.pSize = new Float32Array(N);
    this.pAlpha = new Float32Array(N);
    this.pLife = new Float32Array(N);
    this.pMax = new Float32Array(N);
    this.pGrav = new Float32Array(N);
    this.pDrag = new Float32Array(N);
    this.pNext = 0;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pPos, 3));
    g.setAttribute('aColor', new THREE.BufferAttribute(this.pCol, 3));
    g.setAttribute('aSize', new THREE.BufferAttribute(this.pSize, 1));
    g.setAttribute('aAlpha', new THREE.BufferAttribute(this.pAlpha, 1));
    this.pMat = new THREE.ShaderMaterial({
      uniforms: { uMap: { value: makeGlowTex() }, uScale: { value: 600 } },
      vertexShader: /* glsl */ `
        attribute float aSize, aAlpha;
        attribute vec3 aColor;
        uniform float uScale;
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          vColor = aColor;
          vAlpha = aAlpha;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = aSize * uScale / -mv.z;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        precision highp float;
        uniform sampler2D uMap;
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          float a = texture2D(uMap, gl_PointCoord).a;
          gl_FragColor = vec4(vColor * a * vAlpha, 1.0);
        }`,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.scaleMats.push(this.pMat);
    this.points = new THREE.Points(g, this.pMat);
    this.points.frustumCulled = false;
    this.scene.add(this.points);
  }

  spawn(x, y, z, vx, vy, vz, r, g, b, size, life, grav = 0, drag = 0.5) {
    const i = this.pNext;
    this.pNext = (i + 1) % this.pN;
    const j = i * 3;
    this.pPos[j] = x;
    this.pPos[j + 1] = y;
    this.pPos[j + 2] = z;
    this.pVel[j] = vx;
    this.pVel[j + 1] = vy;
    this.pVel[j + 2] = vz;
    this.pCol[j] = r;
    this.pCol[j + 1] = g;
    this.pCol[j + 2] = b;
    this.pSize[i] = size;
    this.pLife[i] = life;
    this.pMax[i] = life;
    this.pGrav[i] = grav;
    this.pDrag[i] = drag;
  }

  burst(pos, n, color, speed, size, life, up = 0.4, grav = 0) {
    const c = new THREE.Color(color);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const e = (Math.random() - 0.5 + up) * Math.PI * 0.5;
      const s = speed * (0.3 + Math.random() * 0.7);
      this.spawn(
        pos.x, pos.y, pos.z,
        Math.cos(a) * Math.cos(e) * s, Math.sin(e) * s, Math.sin(a) * Math.cos(e) * s,
        c.r, c.g, c.b, size * (0.5 + Math.random()), life * (0.5 + Math.random() * 0.8), grav, 1.5
      );
    }
  }

  // ---------- rain ----------
  initRain() {
    const N = 2800;
    const pos = new Float32Array(N * 6);
    const end = new Float32Array(N * 2);
    for (let i = 0; i < N; i++) {
      const x = Math.random();
      const y = Math.random();
      const z = Math.random();
      pos.set([x, y, z, x, y, z], i * 6);
      end[i * 2 + 1] = 1;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aEnd', new THREE.BufferAttribute(end, 1));
    this.rainMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: FX.time,
        uCam: { value: new THREE.Vector3() },
        uBox: { value: new THREE.Vector3(44, 26, 44) },
        uVel: { value: new THREE.Vector3(2.5, -24, 1.2) },
        uLen: { value: 0.95 },
        uOpacity: { value: 0.32 },
      },
      vertexShader: /* glsl */ `
        attribute float aEnd;
        uniform float uTime, uLen;
        uniform vec3 uCam, uBox, uVel;
        uniform float uOpacity;
        varying float vA;
        void main() {
          vec3 p = position * uBox + uVel * uTime;
          vec3 q = mod(p - uCam + uBox * 0.5, uBox) - uBox * 0.5;
          q -= normalize(uVel) * uLen * aEnd;
          vec4 mv = viewMatrix * vec4(q + uCam, 1.0);
          vA = (1.0 - aEnd * 0.85) * smoothstep(24.0, 3.0, -mv.z);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        precision highp float;
        varying float vA;
        void main() { gl_FragColor = vec4(vec3(0.5, 0.62, 0.8) * vA * uOpacity, 1.0); }`,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.rain = new THREE.LineSegments(g, this.rainMat);
    this.rain.frustumCulled = false;
    this.scene.add(this.rain);
  }

  // ---------- fire ----------
  initFire() {
    this.fireSpots = [];
    this.fireLights = [];
    for (let i = 0; i < 2; i++) {
      const l = new THREE.PointLight(0xff7a2a, 0, 42, 2);
      this.scene.add(l);
      this.fireLights.push(l);
    }
    this.fireGeo = null;
    this.fireMats = [
      this.riserMat({ uHeight: 4.6, uSize0: 2.0, uSize1: 0.7, uSway: 0.9, uRate: 0.75, uC0: [3.2, 2.3, 1.0], uC1: [2.6, 0.6, 0.08], uC2: [0.5, 0.05, 0.0], uAlpha: 0.8 }),
      this.riserMat({ uHeight: 9.5, uSize0: 0.16, uSize1: 0.05, uSway: 2.6, uRate: 0.3, uC0: [3.0, 1.6, 0.4], uC1: [2.6, 0.7, 0.1], uC2: [0.8, 0.1, 0.0], uAlpha: 1.0 }),
      this.riserMat({ uHeight: 8.5, uSize0: 3.0, uSize1: 6.5, uSway: 1.6, uRate: 0.2, uC0: [0.5, 0.2, 0.06], uC1: [0.16, 0.09, 0.07], uC2: [0.03, 0.03, 0.04], uAlpha: 0.22 }),
    ];
  }

  riserMat(u) {
    const m = new THREE.ShaderMaterial({
      uniforms: {
        uTime: FX.time,
        uScale: { value: 600 },
        uHeight: { value: u.uHeight },
        uSize0: { value: u.uSize0 },
        uSize1: { value: u.uSize1 },
        uSway: { value: u.uSway },
        uRate: { value: u.uRate },
        uC0: { value: new THREE.Vector3(...u.uC0) },
        uC1: { value: new THREE.Vector3(...u.uC1) },
        uC2: { value: new THREE.Vector3(...u.uC2) },
        uAlpha: { value: u.uAlpha },
      },
      vertexShader: RISER_VS,
      fragmentShader: RISER_FS,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.scaleMats.push(m);
    return m;
  }

  setFires(spots) {
    this.fireSpots = spots;
    const per = 110;
    const n = spots.length * per;
    const o = new Float32Array(n * 3);
    const s = new Float32Array(n * 4);
    let k = 0;
    for (const f of spots) {
      for (let i = 0; i < per; i++) {
        o[k * 3] = f.x + (Math.random() - 0.5) * 1.6 * f.scale;
        o[k * 3 + 1] = f.y + 0.2;
        o[k * 3 + 2] = f.z + (Math.random() - 0.5) * 1.6 * f.scale;
        s[k * 4] = Math.random();
        s[k * 4 + 1] = Math.random();
        s[k * 4 + 2] = Math.random();
        s[k * 4 + 3] = f.scale;
        k++;
      }
    }
    if (this.fireGeo) this.fireGeo.dispose();
    this.fireGeo = new THREE.BufferGeometry();
    this.fireGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    this.fireGeo.setAttribute('aOrigin', new THREE.BufferAttribute(o, 3));
    this.fireGeo.setAttribute('aSeed', new THREE.BufferAttribute(s, 4));
    if (this.firePts) for (const p of this.firePts) this.scene.remove(p);
    this.firePts = this.fireMats.map((m) => {
      const p = new THREE.Points(this.fireGeo, m);
      p.frustumCulled = false;
      this.scene.add(p);
      return p;
    });
    const big = [...spots].sort((a, b) => b.scale - a.scale).slice(0, 2);
    big.forEach((f, i) => this.fireLights[i].position.set(f.x, 2.2, f.z));
  }

  // ---------- void motes ----------
  initVoid() {
    const N = 420;
    const o = new Float32Array(N * 3);
    const s = new Float32Array(N * 4);
    for (let i = 0; i < N; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = Math.sqrt(Math.random()) * 20;
      o[i * 3] = Math.cos(a) * r;
      o[i * 3 + 1] = 0;
      o[i * 3 + 2] = Math.sin(a) * r;
      for (let k = 0; k < 4; k++) s[i * 4 + k] = Math.random();
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3));
    g.setAttribute('aOrigin', new THREE.BufferAttribute(o, 3));
    g.setAttribute('aSeed', new THREE.BufferAttribute(s, 4));
    this.voidMat = this.riserMat({ uHeight: 16, uSize0: 0.22, uSize1: 0.05, uSway: 3.2, uRate: 0.12, uC0: [3, 3, 3.2], uC1: [2, 2, 2.3], uC2: [1, 1, 1.2], uAlpha: 1 });
    this.voidPts = new THREE.Points(g, this.voidMat);
    this.voidPts.frustumCulled = false;
    this.voidPts.visible = false;
    this.scene.add(this.voidPts);
  }

  // ---------- rings ----------
  initRings() {
    this.rings = [];
    const geo = new THREE.RingGeometry(0.84, 1, 72);
    geo.rotateX(-Math.PI / 2);
    for (let i = 0; i < 10; i++) {
      const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
      m.visible = false;
      this.scene.add(m);
      this.rings.push({ mesh: m, t: 0, dur: 1, r0: 0, r1: 1, a: 1 });
    }
  }

  ring(pos, radius, dur, color, y = 0.09, from = 0.2) {
    const r = this.rings.find((x) => !x.mesh.visible) || this.rings[0];
    r.mesh.visible = true;
    r.mesh.position.set(pos.x, y, pos.z);
    r.mesh.material.color.set(color);
    r.t = 0;
    r.dur = dur;
    r.r0 = radius * from;
    r.r1 = radius;
    r.a = 1;
  }

  // ---------- bolts ----------
  initBolts() {
    this.bolts = [];
    const geo = new THREE.BoxGeometry(1, 1, 1);
    const X = new THREE.Vector3(1, 0, 0);
    for (let i = 0; i < 5; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 3, 3), transparent: true, opacity: 1, blending: THREE.AdditiveBlending, depthWrite: false });
      const segs = [];
      const g = new THREE.Group();
      for (let k = 0; k < 12; k++) {
        const m = new THREE.Mesh(geo, mat);
        g.add(m);
        segs.push(m);
      }
      g.visible = false;
      this.scene.add(g);
      this.bolts.push({ group: g, segs, mat, t: 0, dur: 0.18, a: new THREE.Vector3(), b: new THREE.Vector3(), X, jitter: 0.5 });
    }
  }

  bolt(a, b, color, thick = 0.07, dur = 0.18) {
    const bo = this.bolts.find((x) => !x.group.visible) || this.bolts[0];
    bo.group.visible = true;
    bo.a.copy(a);
    bo.b.copy(b);
    bo.t = 0;
    bo.dur = dur;
    bo.thick = thick;
    bo.jitter = Math.min(1.2, a.distanceTo(b) * 0.045);
    bo.mat.color.set(color).multiplyScalar(3);
    this.layoutBolt(bo);
  }

  layoutBolt(bo) {
    const dir = new THREE.Vector3().subVectors(bo.b, bo.a);
    const len = dir.length();
    const n = bo.segs.length;
    const pts = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const p = new THREE.Vector3().copy(bo.a).addScaledVector(dir, t);
      if (i > 0 && i < n) {
        const k = bo.jitter * Math.sin(t * Math.PI);
        p.x += (Math.random() - 0.5) * k;
        p.y += (Math.random() - 0.5) * k;
        p.z += (Math.random() - 0.5) * k;
      }
      pts.push(p);
    }
    const d = new THREE.Vector3();
    const q = new THREE.Quaternion();
    for (let i = 0; i < n; i++) {
      const m = bo.segs[i];
      d.subVectors(pts[i + 1], pts[i]);
      const l = d.length();
      m.position.copy(pts[i]).addScaledVector(d, 0.5);
      m.scale.set(l, bo.thick, bo.thick);
      q.setFromUnitVectors(bo.X, d.normalize());
      m.quaternion.copy(q);
    }
    return len;
  }

  // ---------- mid beam ----------
  initBeam() {
    const geo = new THREE.ConeGeometry(3.4, 12, 28, 1, true);
    geo.translate(0, -6, 0);
    geo.rotateX(-Math.PI / 2);
    this.beamMat = makeConeMaterial(0x59f3ff, 0.9);
    this.beam = new THREE.Mesh(geo, this.beamMat);
    this.beam.visible = false;
    this.beam.frustumCulled = false;
    this.scene.add(this.beam);
    this.beamOn = false;
  }

  setBeam(on, origin, dir) {
    this.beamOn = on;
    this.beam.visible = on;
    if (on && origin) {
      this.beam.position.copy(origin);
      this.beam.rotation.set(0, Math.atan2(dir.x, dir.z), 0);
    }
  }

  // ---------- rain ripples ----------
  initRipples() {
    const N = 90;
    const geo = new THREE.PlaneGeometry(1, 1);
    geo.rotateX(-Math.PI / 2);
    const seeds = new Float32Array(N * 4);
    for (let i = 0; i < N * 4; i++) seeds[i] = Math.random();
    geo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 4));
    this.rippleMat = new THREE.ShaderMaterial({
      uniforms: { uTime: FX.time, uCam: { value: new THREE.Vector3() }, uBox: { value: 36 } },
      vertexShader: /* glsl */ `
        attribute vec4 aSeed;
        uniform float uTime, uBox;
        uniform vec3 uCam;
        varying vec2 vUv;
        varying float vT;
        void main() {
          vUv = uv;
          float t = fract(uTime * (0.9 + aSeed.x * 0.5) + aSeed.y);
          vT = t;
          vec2 p = aSeed.zw * uBox;
          p = mod(p - uCam.xz + uBox * 0.5, uBox) - uBox * 0.5 + uCam.xz;
          float s = 0.15 + t * 0.7;
          vec4 mv = viewMatrix * vec4(p.x + position.x * s, 0.035, p.y + position.z * s, 1.0);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        precision highp float;
        varying vec2 vUv;
        varying float vT;
        void main() {
          float r = length(vUv - 0.5) * 2.0;
          float ring = smoothstep(0.72, 0.86, r) * smoothstep(1.0, 0.9, r);
          gl_FragColor = vec4(vec3(0.55, 0.65, 0.8) * ring * (1.0 - vT) * 0.5, 1.0);
        }`,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.ripples = new THREE.InstancedMesh(geo, this.rippleMat, N);
    const m = new THREE.Matrix4();
    for (let i = 0; i < N; i++) this.ripples.setMatrixAt(i, m);
    this.ripples.frustumCulled = false;
    this.scene.add(this.ripples);
  }

  // ---------- beacons ----------
  initBeacons() {
    this.beacons = [];
    const geo = new THREE.CylinderGeometry(0.55, 0.55, 46, 14, 1, true);
    geo.rotateX(Math.PI);
    geo.translate(0, 23, 0);
    for (let i = 0; i < 4; i++) {
      const m = new THREE.Mesh(geo, makeConeMaterial(0xffb347, 0.9));
      m.visible = false;
      m.frustumCulled = false;
      this.scene.add(m);
      this.beacons.push(m);
    }
  }

  setBeacons(list) {
    this.beacons.forEach((b, i) => {
      const it = list[i];
      b.visible = !!it;
      if (it) {
        b.position.set(it.pos.x, 0.05, it.pos.z);
        b.material.uniforms.uColor.value.set(it.color || 0xffb347);
      }
    });
  }

  update(dt, camera) {
    const t = FX.time.value;
    const N = this.pN;
    for (let i = 0; i < N; i++) {
      if (this.pLife[i] <= 0) {
        this.pAlpha[i] = 0;
        continue;
      }
      this.pLife[i] -= dt;
      const j = i * 3;
      const dr = Math.max(0, 1 - this.pDrag[i] * dt);
      this.pVel[j] *= dr;
      this.pVel[j + 1] = this.pVel[j + 1] * dr - this.pGrav[i] * dt;
      this.pVel[j + 2] *= dr;
      this.pPos[j] += this.pVel[j] * dt;
      this.pPos[j + 1] += this.pVel[j + 1] * dt;
      this.pPos[j + 2] += this.pVel[j + 2] * dt;
      if (this.pPos[j + 1] < 0.03) {
        this.pPos[j + 1] = 0.03;
        this.pVel[j + 1] *= -0.3;
      }
      this.pAlpha[i] = Math.max(0, this.pLife[i] / this.pMax[i]);
    }
    const ga = this.points.geometry.attributes;
    ga.position.needsUpdate = true;
    ga.aColor.needsUpdate = true;
    ga.aSize.needsUpdate = true;
    ga.aAlpha.needsUpdate = true;

    this.rainMat.uniforms.uCam.value.copy(camera.position);
    this.rippleMat.uniforms.uCam.value.copy(camera.position);

    this.fireLights.forEach((l, i) => {
      const f = 0.75 + 0.25 * Math.sin(t * 11 + i * 2) * Math.sin(t * 7.3 + i);
      l.intensity = 950 * f;
    });

    for (const r of this.rings) {
      if (!r.mesh.visible) continue;
      r.t += dt;
      const k = r.t / r.dur;
      if (k >= 1) {
        r.mesh.visible = false;
        continue;
      }
      const e = 1 - (1 - k) * (1 - k);
      r.mesh.scale.setScalar(r.r0 + (r.r1 - r.r0) * e);
      r.mesh.material.opacity = (1 - k) * r.a;
    }
    for (const b of this.bolts) {
      if (!b.group.visible) continue;
      b.t += dt;
      if (b.t >= b.dur) {
        b.group.visible = false;
        continue;
      }
      this.layoutBolt(b);
      b.mat.opacity = 1 - b.t / b.dur;
    }
    if (this.beamOn) {
      this.beamMat.uniforms.uPower.value = 0.75 + 0.25 * Math.sin(t * 14);
    }
  }
}
