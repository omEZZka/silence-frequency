import * as THREE from 'three';
import { FX } from './renderer.js';

export const GLSL_NOISE = /* glsl */ `
  float hash12(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * .1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }
  float vnoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash12(i), hash12(i + vec2(1., 0.)), f.x),
               mix(hash12(i + vec2(0., 1.)), hash12(i + vec2(1., 1.)), f.x), f.y);
  }
  float fbm(vec2 p) {
    float a = 0.5, s = 0.0;
    for (int i = 0; i < 4; i++) { s += a * vnoise(p); p = p * 2.02 + 13.7; a *= 0.5; }
    return s;
  }`;

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function cv(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

export function tex(c, srgb = false, rx = 1, ry = 1) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rx, ry);
  t.anisotropy = 4;
  return t;
}

export function heightToNormal(src, strength = 2) {
  const w = src.width;
  const h = src.height;
  const s = src.getContext('2d').getImageData(0, 0, w, h).data;
  const out = cv(w, h);
  const octx = out.getContext('2d');
  const img = octx.createImageData(w, h);
  const d = img.data;
  const H = (x, y) => s[(((y + h) % h) * w + ((x + w) % w)) * 4] / 255;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = (H(x + 1, y) - H(x - 1, y)) * strength;
      const dy = (H(x, y + 1) - H(x, y - 1)) * strength;
      const inv = 1 / Math.hypot(dx, dy, 1);
      const i = (y * w + x) * 4;
      d[i] = (-dx * inv * 0.5 + 0.5) * 255;
      d[i + 1] = (dy * inv * 0.5 + 0.5) * 255;
      d[i + 2] = (inv * 0.5 + 0.5) * 255;
      d[i + 3] = 255;
    }
  }
  octx.putImageData(img, 0, 0);
  return out;
}

export function makeGroundTextures() {
  const S = 512;
  const col = cv(S, S);
  const rough = cv(S, S);
  const hgt = cv(S, S);
  const c = col.getContext('2d');
  const r = rough.getContext('2d');
  const h = hgt.getContext('2d');
  const R = rng(11);
  c.fillStyle = '#1c1e22';
  c.fillRect(0, 0, S, S);
  r.fillStyle = '#c4c4c4';
  r.fillRect(0, 0, S, S);
  h.fillStyle = '#808080';
  h.fillRect(0, 0, S, S);
  for (let i = 0; i < 14000; i++) {
    const x = R() * S;
    const y = R() * S;
    const s = 0.6 + R() * 1.8;
    const v = (14 + R() * 46) | 0;
    c.fillStyle = `rgba(${v},${v},${v + 5},${0.25 + R() * 0.45})`;
    c.fillRect(x, y, s, s);
    const hv = (90 + R() * 150) | 0;
    h.fillStyle = `rgba(${hv},${hv},${hv},0.55)`;
    h.fillRect(x, y, s, s);
  }
  c.strokeStyle = 'rgba(0,0,0,0.5)';
  h.strokeStyle = 'rgba(20,20,20,0.8)';
  for (let i = 0; i < 9; i++) {
    let x = R() * S;
    let y = R() * S;
    c.lineWidth = 1 + R();
    h.lineWidth = 2;
    c.beginPath();
    h.beginPath();
    c.moveTo(x, y);
    h.moveTo(x, y);
    for (let k = 0; k < 8; k++) {
      x += (R() - 0.5) * 60;
      y += (R() - 0.5) * 60;
      c.lineTo(x, y);
      h.lineTo(x, y);
    }
    c.stroke();
    h.stroke();
  }
  for (let i = 0; i < 12; i++) {
    const x = R() * S;
    const y = R() * S;
    const rad = 26 + R() * 64;
    for (const ox of [-S, 0, S]) {
      for (const oy of [-S, 0, S]) {
        const px = x + ox;
        const py = y + oy;
        if (px < -rad || px > S + rad || py < -rad || py > S + rad) continue;
        const g = r.createRadialGradient(px, py, rad * 0.15, px, py, rad);
        g.addColorStop(0, 'rgba(58,58,58,0.95)');
        g.addColorStop(0.65, 'rgba(72,72,72,0.8)');
        g.addColorStop(1, 'rgba(190,190,190,0)');
        r.fillStyle = g;
        r.beginPath();
        r.arc(px, py, rad, 0, 6.3);
        r.fill();
        const g2 = c.createRadialGradient(px, py, rad * 0.15, px, py, rad);
        g2.addColorStop(0, 'rgba(4,5,7,0.6)');
        g2.addColorStop(1, 'rgba(4,5,7,0)');
        c.fillStyle = g2;
        c.beginPath();
        c.arc(px, py, rad, 0, 6.3);
        c.fill();
        const g3 = h.createRadialGradient(px, py, rad * 0.2, px, py, rad);
        g3.addColorStop(0, 'rgba(128,128,128,0.95)');
        g3.addColorStop(1, 'rgba(128,128,128,0)');
        h.fillStyle = g3;
        h.beginPath();
        h.arc(px, py, rad, 0, 6.3);
        h.fill();
      }
    }
  }
  return { map: tex(col, true), roughnessMap: tex(rough), normalMap: tex(heightToNormal(hgt, 2.5)) };
}

export function makeFacade(seed) {
  const S = 512;
  const N = 8;
  const cs = S / N;
  const col = cv(S, S);
  const emi = cv(S, S);
  const rough = cv(S, S);
  const R = rng(seed * 131 + 7);
  const c = col.getContext('2d');
  const e = emi.getContext('2d');
  const r = rough.getContext('2d');
  const walls = ['#25282d', '#2c2824', '#1f242b', '#2c2b30', '#262c2e', '#322a20', '#20262a', '#2a2a2a'];
  c.fillStyle = walls[seed % walls.length];
  c.fillRect(0, 0, S, S);
  e.fillStyle = '#000';
  e.fillRect(0, 0, S, S);
  r.fillStyle = '#e0e0e0';
  r.fillRect(0, 0, S, S);
  for (let i = 0; i < 2600; i++) {
    const v = (10 + R() * 50) | 0;
    c.fillStyle = `rgba(${v},${v},${v},${0.1 + R() * 0.2})`;
    c.fillRect(R() * S, R() * S, 2 + R() * 5, 1 + R() * 3);
  }
  c.fillStyle = 'rgba(0,0,0,0.4)';
  for (let j = 0; j <= N; j++) c.fillRect(0, j * cs - 1, S, 2);
  const lit = 0.14 + R() * 0.2;
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      const x = i * cs;
      const y = j * cs;
      const wx = x + cs * 0.2;
      const wy = y + cs * 0.22;
      const ww = cs * 0.6;
      const wh = cs * 0.56;
      c.fillStyle = '#0a0c10';
      c.fillRect(wx - 3, wy - 3, ww + 6, wh + 6);
      c.fillStyle = '#101a24';
      c.fillRect(wx, wy, ww, wh);
      r.fillStyle = '#202020';
      r.fillRect(wx, wy, ww, wh);
      if (R() < lit) {
        const warm = R() < 0.75;
        const k = 0.5 + R() * 0.5;
        const b = warm ? [255, (185 + R() * 45) | 0, (100 + R() * 60) | 0] : [(140 + R() * 50) | 0, (190 + R() * 40) | 0, 255];
        const g = e.createLinearGradient(0, wy, 0, wy + wh);
        g.addColorStop(0, `rgb(${(b[0] * k) | 0},${(b[1] * k) | 0},${(b[2] * k) | 0})`);
        g.addColorStop(1, `rgb(${(b[0] * k * 0.4) | 0},${(b[1] * k * 0.4) | 0},${(b[2] * k * 0.5) | 0})`);
        e.fillStyle = g;
        e.fillRect(wx, wy, ww, wh);
        if (R() < 0.5) {
          e.fillStyle = 'rgba(0,0,0,0.5)';
          e.fillRect(wx + (R() < 0.5 ? 0 : ww * 0.6), wy, ww * 0.4, wh);
        }
        e.fillStyle = 'rgba(0,0,0,0.75)';
        e.fillRect(wx + ww / 2 - 1, wy, 2, wh);
      }
    }
  }
  return { map: tex(col, true), emissiveMap: tex(emi, true), roughnessMap: tex(rough) };
}

export function makeShopTex(seed) {
  const col = cv(512, 128);
  const emi = cv(512, 128);
  const rough = cv(512, 128);
  const R = rng(seed * 77 + 5);
  const c = col.getContext('2d');
  const e = emi.getContext('2d');
  const r = rough.getContext('2d');
  c.fillStyle = '#1b1d21';
  c.fillRect(0, 0, 512, 128);
  e.fillStyle = '#000';
  e.fillRect(0, 0, 512, 128);
  r.fillStyle = '#d0d0d0';
  r.fillRect(0, 0, 512, 128);
  for (let i = 0; i < 4; i++) {
    const x0 = i * 128;
    c.fillStyle = '#0a0c10';
    c.fillRect(x0 + 8, 30, 112, 86);
    r.fillStyle = '#1c1c1c';
    r.fillRect(x0 + 8, 30, 112, 86);
    if (R() < 0.62) {
      const k = 0.55 + R() * 0.45;
      const b = R() < 0.7 ? [255, (195 + R() * 35) | 0, (120 + R() * 45) | 0] : [160, 205, 255];
      const g = e.createLinearGradient(0, 30, 0, 116);
      g.addColorStop(0, `rgb(${(b[0] * k) | 0},${(b[1] * k) | 0},${(b[2] * k) | 0})`);
      g.addColorStop(1, `rgb(${(b[0] * k * 0.4) | 0},${(b[1] * k * 0.4) | 0},${(b[2] * k * 0.4) | 0})`);
      e.fillStyle = g;
      e.fillRect(x0 + 8, 30, 112, 86);
      e.fillStyle = 'rgba(0,0,0,0.5)';
      for (let k2 = 0; k2 < 3; k2++) e.fillRect(x0 + 8, 52 + k2 * 20, 112, 3);
      for (let k2 = 0; k2 < 6; k2++) {
        if (R() < 0.7) e.fillRect(x0 + 12 + R() * 100, 38 + R() * 20, 6 + R() * 10, 10 + R() * 12);
      }
    }
    if (R() < 0.4) {
      c.fillStyle = '#0e1014';
      c.fillRect(x0 + 50, 40, 28, 88);
    }
  }
  return { map: tex(col, true), emissiveMap: tex(emi, true), roughnessMap: tex(rough) };
}

export function makeTileTex() {
  const S = 256;
  const c0 = cv(S, S);
  const c = c0.getContext('2d');
  const R = rng(5);
  c.fillStyle = '#2a2d31';
  c.fillRect(0, 0, S, S);
  for (let i = 0; i < 3000; i++) {
    const v = (20 + R() * 50) | 0;
    c.fillStyle = `rgba(${v},${v},${v + 4},${0.2 + R() * 0.3})`;
    c.fillRect(R() * S, R() * S, 1 + R() * 2, 1 + R() * 2);
  }
  c.fillStyle = 'rgba(0,0,0,0.55)';
  for (let i = 0; i <= 4; i++) {
    c.fillRect(i * 64 - 1, 0, 2, S);
    c.fillRect(0, i * 64 - 1, S, 2);
  }
  return tex(c0, true);
}

export function makeBrickTex() {
  const S = 256;
  const c0 = cv(S, S);
  const c = c0.getContext('2d');
  const R = rng(23);
  c.fillStyle = '#14100e';
  c.fillRect(0, 0, S, S);
  for (let j = 0; j < 16; j++) {
    for (let i = -1; i < 8; i++) {
      const x = i * 32 + (j % 2 ? 16 : 0);
      const v = R();
      c.fillStyle = `rgb(${(50 + v * 30) | 0},${(30 + v * 16) | 0},${(24 + v * 12) | 0})`;
      c.fillRect(x + 1, j * 16 + 1, 30, 14);
    }
  }
  for (let i = 0; i < 1500; i++) {
    c.fillStyle = `rgba(0,0,0,${R() * 0.25})`;
    c.fillRect(R() * S, R() * S, 2 + R() * 6, 2 + R() * 6);
  }
  return tex(c0, true);
}

export function makeRoofTex() {
  const S = 128;
  const c0 = cv(S, S);
  const c = c0.getContext('2d');
  const R = rng(41);
  c.fillStyle = '#16181b';
  c.fillRect(0, 0, S, S);
  for (let i = 0; i < 1500; i++) {
    const v = (10 + R() * 40) | 0;
    c.fillStyle = `rgba(${v},${v},${v},0.5)`;
    c.fillRect(R() * S, R() * S, 1 + R() * 2, 1 + R() * 2);
  }
  return tex(c0, true);
}

export function makeNeon(text, color = '#ff3b6b', sub = '') {
  const c0 = cv(512, 128);
  const x = c0.getContext('2d');
  x.clearRect(0, 0, 512, 128);
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  let size = 76;
  x.font = `bold ${size}px "Roboto Condensed", "Arial Narrow", Arial, sans-serif`;
  while (x.measureText(text).width > 470 && size > 20) {
    size -= 4;
    x.font = `bold ${size}px "Roboto Condensed", "Arial Narrow", Arial, sans-serif`;
  }
  const y = sub ? 54 : 64;
  x.shadowColor = color;
  x.shadowBlur = 26;
  x.fillStyle = color;
  x.fillText(text, 256, y);
  x.shadowBlur = 8;
  x.fillStyle = '#ffffff';
  x.globalAlpha = 0.8;
  x.fillText(text, 256, y);
  if (sub) {
    x.globalAlpha = 1;
    x.font = 'bold 22px Arial, sans-serif';
    x.shadowBlur = 12;
    x.fillStyle = color;
    x.fillText(sub, 256, 112);
  }
  const t = new THREE.CanvasTexture(c0);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export function makeGlowTex() {
  const c0 = cv(64, 64);
  const x = c0.getContext('2d');
  const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.25, 'rgba(255,255,255,0.55)');
  g.addColorStop(0.6, 'rgba(255,255,255,0.12)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g;
  x.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c0);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function makeErasedMaterial(t, erase) {
  const m = new THREE.MeshStandardMaterial({
    map: t.map,
    emissiveMap: t.emissiveMap,
    emissive: 0xffffff,
    emissiveIntensity: 1.8,
    roughnessMap: t.roughnessMap,
    roughness: 1,
    metalness: 0.05,
  });
  m.onBeforeCompile = (s) => {
    s.uniforms.uTime = FX.time;
    s.uniforms.uErase = erase;
    s.vertexShader = s.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uTime, uErase;
        varying vec3 vWPos;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vec4 wp0 = modelMatrix * vec4(transformed, 1.0);
        vWPos = wp0.xyz;
        float jb = floor(wp0.y * 3.0) + floor(uTime * 18.0);
        float jv = fract(sin(jb * 12.9898) * 43758.5453);
        transformed.x += (jv - 0.5) * 0.7 * smoothstep(0.0, 0.4, uErase) * step(0.6, jv);`
      );
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uTime, uErase;
        varying vec3 vWPos;
        float h21(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }`
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        {
          vec3 q = floor(vWPos * 5.0);
          float n = h21(q.xy + q.z * 37.0 + floor(uTime * 20.0));
          float front = uErase * 46.0 - vWPos.y + n * 5.0 - 8.0;
          if (front > 0.0) discard;
          float edge = smoothstep(-3.0, 0.0, front);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0), edge);
          totalEmissiveRadiance = mix(totalEmissiveRadiance, vec3(3.5) * step(0.4, n), edge);
        }`
      );
  };
  m.customProgramCacheKey = () => 'erased';
  return m;
}

export function makeWaterMaterial(moonDir, fog) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: FX.time,
      uMoonDir: { value: moonDir },
      uFogColor: { value: fog.color },
      uFogDensity: { value: fog.density },
    },
    vertexShader: /* glsl */ `
      varying vec3 vW;
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0);
        vW = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying vec3 vW;
      uniform float uTime, uFogDensity;
      uniform vec3 uMoonDir, uFogColor;
      ${GLSL_NOISE}
      float wh(vec2 p, float t) {
        return fbm(p * 0.12 + vec2(t * 0.03, t * 0.05)) + 0.5 * fbm(p * 0.45 - vec2(t * 0.08, t * 0.04));
      }
      void main() {
        vec2 p = vW.xz;
        float e = 0.35;
        float h0 = wh(p, uTime);
        float hx = wh(p + vec2(e, 0.0), uTime);
        float hz = wh(p + vec2(0.0, e), uTime);
        vec3 n = normalize(vec3(-(hx - h0) / e * 2.4, 1.0, -(hz - h0) / e * 2.4));
        vec3 v = normalize(cameraPosition - vW);
        float fres = pow(1.0 - max(dot(n, v), 0.0), 4.0);
        vec3 rr = reflect(-v, n);
        vec3 sky = mix(vec3(0.03, 0.05, 0.075), vec3(0.008, 0.012, 0.03), clamp(rr.y * 1.5, 0.0, 1.0));
        vec3 col = mix(vec3(0.004, 0.012, 0.018), sky, 0.15 + 0.85 * fres);
        vec3 r = reflect(-uMoonDir, n);
        float rd = max(dot(r, v), 0.0);
        col += vec3(1.6, 1.8, 2.3) * pow(rd, 180.0) * 1.4 + vec3(0.25, 0.3, 0.42) * pow(rd, 18.0) * 0.22;
        float dist = length(cameraPosition - vW);
        float f = 1.0 - exp(-uFogDensity * uFogDensity * dist * dist);
        col = mix(col, uFogColor, f);
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
}

export function makeConeMaterial(color = 0xffa64d, power = 1.0) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(color) },
      uPower: { value: power },
    },
    vertexShader: /* glsl */ `
      varying vec3 vN;
      varying vec3 vV;
      varying vec2 vUv;
      varying vec3 vC;
      void main() {
        vUv = uv;
        vec4 p = vec4(position, 1.0);
        #ifdef USE_INSTANCING
          p = instanceMatrix * p;
        #endif
        vec4 mv = modelViewMatrix * p;
        vN = normalize(normalMatrix * normal);
        vV = -mv.xyz;
        #ifdef USE_INSTANCING_COLOR
          vC = instanceColor;
        #else
          vC = vec3(1.0);
        #endif
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      precision highp float;
      uniform vec3 uColor;
      uniform float uPower;
      varying vec3 vN;
      varying vec3 vV;
      varying vec2 vUv;
      varying vec3 vC;
      void main() {
        float f = abs(dot(normalize(vN), normalize(vV)));
        float a = pow(f, 1.6) * pow(vUv.y, 1.4) * uPower;
        a *= exp(-length(vV) * 0.028);
        a *= smoothstep(1.5, 9.0, length(vV));
        gl_FragColor = vec4(uColor * vC * a, 1.0);
      }`,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    fog: false,
  });
}

export function makeVoidMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: FX.time, uAmount: { value: 1 } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying vec2 vUv;
      uniform float uTime, uAmount;
      ${GLSL_NOISE}
      void main() {
        vec2 p = vUv - 0.5;
        float r = length(p) * 2.0;
        float n = fbm(p * 14.0 + uTime * 0.15);
        float m = smoothstep(1.0, 0.5, r + (n - 0.5) * 0.55) * uAmount;
        float st = hash12(floor(gl_FragCoord.xy / 2.0) + floor(uTime * 30.0));
        gl_FragColor = vec4(vec3(1.5 + st * 1.7), m * 0.97);
      }`,
    transparent: true,
    depthWrite: false,
    fog: false,
  });
}

export function makePaleMaterial() {
  const m = new THREE.MeshStandardMaterial({
    color: 0xdfe4ea,
    roughness: 0.95,
    emissive: 0xffffff,
    emissiveIntensity: 0.4,
  });
  const u = { uMem: { value: 0 }, uDissolve: { value: 0 } };
  m.userData.u = u;
  m.onBeforeCompile = (s) => {
    s.uniforms.uTime = FX.time;
    s.uniforms.uMem = u.uMem;
    s.uniforms.uDissolve = u.uDissolve;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime, uMem, uDissolve;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float b = floor(position.y * 14.0 + uTime * 9.0);
        float j = fract(sin(b * 12.9898) * 43758.5453);
        transformed.x += (j - 0.5) * 0.09 * (1.0 - uMem) * step(0.72, j);
        transformed += normal * 0.012 * sin(uTime * 7.0 + position.y * 20.0) * (1.0 - uMem);`
      );
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uTime, uMem, uDissolve;')
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        float pn = fract(sin(dot(floor(gl_FragCoord.xy / 3.0) + floor(uTime * 30.0), vec2(12.9898, 78.233))) * 43758.5453);
        totalEmissiveRadiance *= 0.55 + 0.9 * step(0.5, pn) * (1.0 - uMem);
        if (pn < uDissolve) discard;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.82, 0.55, 0.4), uMem);`
      );
  };
  m.customProgramCacheKey = () => 'pale';
  return m;
}

export function makeStaticMaterial(fog) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: FX.time,
      uHit: { value: 0 },
      uFogColor: { value: fog.color },
      uFogDensity: { value: fog.density },
    },
    vertexShader: /* glsl */ `
      uniform float uTime, uHit;
      varying vec3 vN;
      varying vec3 vV;
      varying float vD;
      ${GLSL_NOISE}
      void main() {
        vec3 p = position;
        float d = vnoise(p.xy * 3.0 + uTime * 3.0) * 0.35 + vnoise(p.yz * 4.0 - uTime * 4.0) * 0.25;
        p += normal * (d - 0.3) * 0.55 * (1.0 + uHit * 1.5);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        vN = normalize(normalMatrix * normal);
        vV = -mv.xyz;
        vD = length(mv.xyz);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      precision highp float;
      uniform float uTime, uHit, uFogDensity;
      uniform vec3 uFogColor;
      varying vec3 vN;
      varying vec3 vV;
      varying float vD;
      float h(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
      void main() {
        vec2 px = floor(gl_FragCoord.xy / 2.0);
        float n = h(px + floor(uTime * 40.0) * 7.0);
        float rim = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.0);
        vec3 col = mix(vec3(0.015), vec3(2.4), step(0.6 - rim * 0.5, n) * (0.3 + rim));
        col += vec3(2.5, 0.4, 0.4) * uHit;
        float f = 1.0 - exp(-uFogDensity * uFogDensity * vD * vD);
        col = mix(col, uFogColor, f);
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
}
